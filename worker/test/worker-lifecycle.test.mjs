import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { createCrc32 } from "../src/crc32.mjs";
import { DEFAULT_LIMITS } from "../src/archive-policy.mjs";
import { createInspectionWorker } from "../src/worker-core.mjs";

function crc32(buffer) {
  const crc = createCrc32();
  crc.update(buffer);
  return crc.digest();
}

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const item of entries) {
    const name = Buffer.from(item.name, "utf8");
    const data = Buffer.from(item.data, "utf8");
    const checksum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + data.length;
  }
  const localData = Buffer.concat(localParts);
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localData.length, 16);
  return Buffer.concat([localData, centralDirectory, end]);
}

function createFakeSupabase(version, options = {}) {
  const state = { rpcCalls: 0, renewCalls: 0, retryCalls: 0, updates: [] };
  return {
    state,
    async rpc(name, args) {
      if (name === "claim_next_upload_for_inspection") {
        state.rpcCalls += 1;
        return { data: [{ ...version, scan_lease_token: "lease-token-001", scan_attempts: version.scan_attempts ?? 1 }], error: null };
      }
      if (name === "renew_upload_inspection_lease") {
        state.renewCalls += 1;
        assert.equal(args.p_version_id, version.version_id);
        assert.equal(args.p_lease_token, "lease-token-001");
        return { data: options.renewLeaseResult ?? true, error: null };
      }
      if (name === "schedule_upload_inspection_retry") {
        state.retryCalls += 1;
        assert.equal(args.p_version_id, version.version_id);
        assert.equal(args.p_lease_token, "lease-token-001");
        return {
          data: options.scheduleRetryResult ?? [{ retry_scheduled: false, retry_at: null }],
          error: null
        };
      }
      throw new Error("unexpected_rpc:" + name);
    },
    from(table) {
      assert.equal(table, "game_versions");
      let values;
      let id;
      let status;
      let leaseToken;
      const query = {
        update(input) { values = input; return query; },
        eq(column, value) {
          if (column === "id") id = value;
          if (column === "status") status = value;
          if (column === "scan_lease_token") leaseToken = value;
          return query;
        },
        select() { return query; },
        async maybeSingle() {
          if (values === undefined) return { data: options.currentVersion ?? null, error: null };
          state.updates.push({ id, status, values });
          return { data: id === version.version_id && status === "scanning" && leaseToken === "lease-token-001" ? { id } : null, error: null };
        }
      };
      return query;
    }
  };
}

function createFakeS3(archive, options = {}) {
  const state = { puts: [], deletes: [], gets: 0 };
  return {
    state,
    async send(command) {
      const name = command.constructor.name;
      if (name === "GetObjectCommand") {
        state.gets += 1;
        assert.equal(command.input.Bucket, "quarantine-bucket");
        if (options.getError) throw options.getError;
        return { Body: Readable.from([archive]), ContentLength: archive.length };
      }
      if (name === "PutObjectCommand") {
        const key = command.input.Key;
        state.puts.push({ key, body: command.input.Body, bucket: command.input.Bucket });
        if (options.failPutKey === key) throw new Error("primary_upload_failure");
        return {};
      }
      if (name === "DeleteObjectsCommand") {
        state.deletes.push(command.input.Delete.Objects);
        if (options.failCleanup) throw new Error("cleanup_failed");
        return { Deleted: command.input.Delete.Objects };
      }
      throw new Error("unexpected_s3_command:" + name);
    }
  };
}

function makeVersion(archive) {
  return {
    version_id: "version-001",
    game_id: "game-001",
    original_object_key: "quarantine/game-001/version-001.zip",
    upload_expected_size_bytes: archive.length,
    scan_lease_token: "lease-token-001",
    scan_attempts: 1
  };
}

function createWorker(supabase, s3, malwareScanner = null) {
  return createInspectionWorker({
    supabase,
    s3,
    quarantineBucket: "quarantine-bucket",
    inspectedBucket: "inspected-bucket",
    limits: { ...DEFAULT_LIMITS, maxArchiveBytes: 1024 * 1024 },
    malwareScanner
  });
}

test("runs a claimed upload through quarantine download, inspection, R2 promotion and DB success", async () => {
  const archive = makeZip([
    { name: "index.html", data: "<!doctype html><title>ok</title>" },
    { name: "assets/game.js", data: "console.log('ok')" }
  ]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version);
  const s3 = createFakeS3(archive);
  const result = await createWorker(supabase, s3).runOnce();

  assert.deepEqual(result, { status: "preview_ready", versionId: version.version_id });
  assert.equal(supabase.state.rpcCalls, 1);
  assert.equal(supabase.state.renewCalls, 1);
  assert.equal(s3.state.gets, 1);
  assert.equal(s3.state.puts.length, 2);
  assert.ok(s3.state.puts.every((put) => put.bucket === "inspected-bucket"));
  assert.deepEqual(s3.state.puts.map((put) => put.key), [
    "games/game-001/versions/version-001/assets/game.js",
    "games/game-001/versions/version-001/index.html"
  ]);
  const update = supabase.state.updates.at(-1).values;
  assert.equal(update.status, "preview_ready");
  assert.equal(update.original_sha256, createHash("sha256").update(archive).digest("hex"));
  assert.equal(update.scan_report.status, "passed");
  assert.equal(update.scan_report.file_count, 2);
  assert.equal(update.scan_report.malware_scan, "not_configured");
  assert.equal(update.manifest.files.length, 2);
  assert.equal(s3.state.deletes.length, 0);
});

test("quarantines a structurally invalid ZIP without promoting any files", async () => {
  const archive = makeZip([{ name: "nested/index.html", data: "<html></html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version);
  const s3 = createFakeS3(archive);
  const result = await createWorker(supabase, s3).runOnce();

  assert.equal(result.status, "quarantined");
  assert.match(result.reason, /root_index_html_missing/);
  assert.equal(s3.state.puts.length, 0);
  const update = supabase.state.updates.at(-1).values;
  assert.equal(update.status, "quarantined");
  assert.equal(update.scan_report.status, "rejected");
  assert.match(update.scan_report.reason, /root_index_html_missing/);
});

test("preserves upload failure, cleans partial R2 objects and persists cleanup diagnostics", async () => {
  const archive = makeZip([
    { name: "index.html", data: "<html>ok</html>" },
    { name: "game.js", data: "throw new Error('x')" }
  ]);
  const version = makeVersion(archive);
  const prefix = "games/game-001/versions/version-001/";
  const supabase = createFakeSupabase(version);
  const s3 = createFakeS3(archive, {
    failPutKey: prefix + "index.html",
    failCleanup: true
  });
  const result = await createWorker(supabase, s3).runOnce();

  assert.equal(result.status, "quarantined");
  assert.match(result.reason, /primary_upload_failure/);
  assert.equal(s3.state.deletes.length, 1);
  assert.deepEqual(s3.state.deletes[0], [{ Key: prefix + "game.js" }]);
  assert.equal(supabase.state.updates.at(-1).values.status, "quarantined");
  assert.deepEqual(supabase.state.updates.at(-1).values.scan_report.cleanup_errors, ["cleanup_failed"]);
  assert.deepEqual(result.cleanupErrors, ["cleanup_failed"]);
});


test("does not download or overwrite a job after its lease has been lost", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>ok</html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version, { renewLeaseResult: false });
  const s3 = createFakeS3(archive);

  await assert.rejects(
    createWorker(supabase, s3).runOnce(),
    /version_scan_lease_lost/
  );
  assert.equal(s3.state.gets, 0);
  assert.equal(supabase.state.updates.length, 0);
});


test("schedules retry with bounded backoff for transient R2 failures", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>ok</html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version, {
    scheduleRetryResult: [{ retry_scheduled: true, retry_at: "2026-12-01T08:30:00Z" }]
  });
  const s3 = createFakeS3(archive, { getError: Object.assign(new Error("R2 temporarily unavailable"), { $metadata: { httpStatusCode: 503 } }) });

  const result = await createWorker(supabase, s3).runOnce();

  assert.equal(result.status, "retry_scheduled");
  assert.equal(result.versionId, version.version_id);
  assert.equal(result.retryAt, "2026-12-01T08:30:00Z");
  assert.equal(result.retryDelaySeconds, 30);
  assert.equal(supabase.state.retryCalls, 1);
  assert.equal(supabase.state.updates.length, 0);
});

test("does not retry malformed archives or other permanent validation failures", async () => {
  const archive = makeZip([{ name: "nested/index.html", data: "<html></html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version);
  const s3 = createFakeS3(archive);

  const result = await createWorker(supabase, s3).runOnce();

  assert.equal(result.status, "quarantined");
  assert.equal(supabase.state.retryCalls, 0);
  assert.equal(supabase.state.updates.at(-1).values.status, "quarantined");
});

test("does not promote a build when ClamAV detects malware", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>test</html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version);
  const s3 = createFakeS3(archive);
  const scanner = async () => ({ status: "infected", signature: "Eicar-Test-Signature" });

  const result = await createWorker(supabase, s3, scanner).runOnce();

  assert.equal(result.status, "quarantined");
  assert.match(result.reason, /malware_detected:Eicar-Test-Signature/);
  assert.equal(s3.state.puts.length, 0);
  assert.equal(supabase.state.updates.at(-1).values.scan_report.malware_scan, "infected");
});

test("records a clean malware verdict before promoting the inspected build", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>safe</html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version);
  const s3 = createFakeS3(archive);
  let scannedFiles = 0;
  const scanner = async ({ manifest }) => {
    scannedFiles = manifest.length;
    return { status: "clean", scannedFiles };
  };

  const result = await createWorker(supabase, s3, scanner).runOnce();

  assert.equal(result.status, "preview_ready");
  assert.equal(scannedFiles, 1);
  assert.equal(supabase.state.updates.at(-1).values.scan_report.malware_scan, "clean");
  assert.equal(s3.state.puts.length, 1);
});

test("retries transient ClamAV connection failures without promoting files", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>safe</html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version, {
    scheduleRetryResult: [{ retry_scheduled: true, retry_at: "2026-12-01T09:30:00Z" }]
  });
  const s3 = createFakeS3(archive);
  const scanner = async () => {
    throw Object.assign(new Error("clamd unavailable"), { code: "ECONNREFUSED" });
  };

  const result = await createWorker(supabase, s3, scanner).runOnce();

  assert.equal(result.status, "retry_scheduled");
  assert.equal(supabase.state.retryCalls, 1);
  assert.equal(s3.state.puts.length, 0);
});


test("moves an upload to dead-letter quarantine when the retry budget is exhausted", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>ok</html>" }]);
  const version = makeVersion(archive);
  version.scan_attempts = 5;
  const supabase = createFakeSupabase(version, {
    scheduleRetryResult: [{ retry_scheduled: false, retry_at: null }],
    currentVersion: { status: "quarantined", scan_report: { retry_exhausted: true } }
  });
  const s3 = createFakeS3(archive, {
    getError: Object.assign(new Error("R2 unavailable"), { $metadata: { httpStatusCode: 503 } })
  });

  const result = await createWorker(supabase, s3).runOnce();

  assert.equal(result.status, "quarantined");
  assert.equal(supabase.state.retryCalls, 1);
  assert.equal(supabase.state.updates.length, 0);
  assert.equal(s3.state.puts.length, 0);
});

test("does not treat a retry refusal caused by a lost lease as dead-letter completion", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>ok</html>" }]);
  const version = makeVersion(archive);
  const supabase = createFakeSupabase(version, {
    scheduleRetryResult: [{ retry_scheduled: false, retry_at: null }],
    currentVersion: { status: "scanning", scan_report: { status: "retrying" } }
  });
  const s3 = createFakeS3(archive, {
    getError: Object.assign(new Error("R2 unavailable"), { $metadata: { httpStatusCode: 503 } })
  });

  await assert.rejects(
    createWorker(supabase, s3).runOnce(),
    /version_scan_lease_lost/
  );
  assert.equal(supabase.state.retryCalls, 1);
  assert.equal(supabase.state.updates.length, 0);
});

test("reports the matching bounded exponential delay for later retry attempts", async () => {
  const archive = makeZip([{ name: "index.html", data: "<html>ok</html>" }]);
  const version = makeVersion(archive);
  version.scan_attempts = 4;
  const supabase = createFakeSupabase(version, {
    scheduleRetryResult: [{ retry_scheduled: true, retry_at: "2026-12-02T09:30:00Z" }]
  });
  const s3 = createFakeS3(archive, {
    getError: Object.assign(new Error("R2 unavailable"), { $metadata: { httpStatusCode: 503 } })
  });

  const result = await createWorker(supabase, s3).runOnce();

  assert.equal(result.status, "retry_scheduled");
  assert.equal(result.retryDelaySeconds, 240);
  assert.equal(supabase.state.retryCalls, 1);
  assert.equal(supabase.state.updates.length, 0);
});
