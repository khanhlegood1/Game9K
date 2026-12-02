import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import { S3Client, CreateBucketCommand, PutObjectCommand, GetObjectCommand, DeleteBucketCommand, DeleteObjectsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { createInspectionWorker } from "../src/worker-core.mjs";
import { DEFAULT_LIMITS } from "../src/archive-policy.mjs";
import { createClamdScanner } from "../src/clamd-scanner.mjs";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const body = Buffer.from(entry.body);
    const crc = crc32(body);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(body.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, body);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(0x0314, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(body.length, 20);
    record.writeUInt32LE(body.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    record.writeUInt32LE(offset, 42);
    central.push(record, name);
    offset += header.length + name.length + body.length;
  }
  const localData = Buffer.concat(local);
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(localData.length, 16);
  return Buffer.concat([localData, directory, end]);
}

function fakeSupabase(versionId, uploadArchive, objectKey = "quarantine/build.zip") {
  const state = { update: null, renewals: 0 };
  return {
    state,
    async rpc(name, args) {
      if (name === "claim_next_upload_for_inspection") {
        return { data: [{ version_id: versionId, game_id: "123e4567-e89b-42d3-a456-426614174000", original_object_key: objectKey, upload_expected_size_bytes: uploadArchive.length, scan_lease_token: "ci-lease", scan_attempts: 1 }], error: null };
      }
      if (name === "renew_upload_inspection_lease") {
        assert.equal(args.p_version_id, versionId);
        state.renewals += 1;
        return { data: true, error: null };
      }
      throw new Error("unexpected_rpc:" + name);
    },
    from(table) {
      assert.equal(table, "game_versions");
      let values;
      const query = {
        update(input) { values = input; return query; },
        eq() { return query; },
        select() { return query; },
        async maybeSingle() {
          state.update = values;
          return { data: { id: versionId }, error: null };
        }
      };
      return query;
    }
  };
}

const endpoint = process.env.S3_ENDPOINT || "http://127.0.0.1:4566";
const endpointUrl = new URL(endpoint);
if (endpointUrl.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(endpointUrl.hostname)) {
  throw new Error("S3 pipeline integration must target a disposable loopback S3 endpoint; refusing external storage.");
}
const accessKeyId = process.env.AWS_ACCESS_KEY_ID || "game9k-ci";
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || "game9k-ci-secret";
const quarantineBucket = "game9k-quarantine-it";
const inspectedBucket = "game9k-inspected-it";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const gameId = "123e4567-e89b-42d3-a456-426614174000";
const archive = makeZip([
  { name: "index.html", body: "<!doctype html><title>MinIO pipeline integration</title>" },
  { name: "assets/game.js", body: "window.game9kIntegration = true;" }
]);
const client = new S3Client({
  region: "us-east-1",
  endpoint,
  forcePathStyle: true,
  credentials: { accessKeyId, secretAccessKey }
});

try {
  for (const Bucket of [quarantineBucket, inspectedBucket]) {
    await client.send(new CreateBucketCommand({ Bucket }));
  }
  await client.send(new PutObjectCommand({
    Bucket: quarantineBucket,
    Key: "quarantine/build.zip",
    Body: archive,
    ContentType: "application/zip"
  }));

  const supabase = fakeSupabase(versionId, archive);
  const malwareScanner = createClamdScanner({
    host: process.env.CLAMD_HOST || "127.0.0.1",
    port: Number(process.env.CLAMD_PORT || 3310),
    timeoutMs: Number(process.env.CLAMD_TIMEOUT_MS || 10_000)
  });
  const worker = createInspectionWorker({
    supabase,
    s3: client,
    quarantineBucket,
    inspectedBucket,
    limits: { ...DEFAULT_LIMITS, maxArchiveBytes: 1024 * 1024 },
    malwareScanner
  });
  const result = await worker.runOnce();
  assert.deepEqual(result, { status: "preview_ready", versionId });
  assert.equal(supabase.state.renewals, 1);
  assert.equal(supabase.state.update.status, "preview_ready");
  assert.equal(supabase.state.update.scan_report.malware_scan, "clean");
  assert.equal(supabase.state.update.original_sha256, createHash("sha256").update(archive).digest("hex"));
  assert.equal(supabase.state.update.manifest.files.length, 2);

  for (const file of supabase.state.update.manifest.files) {
    const key = "games/" + gameId + "/versions/" + versionId + "/" + file.path;
    const object = await client.send(new GetObjectCommand({ Bucket: inspectedBucket, Key: key }));
    const bytes = Buffer.from(await object.Body.transformToByteArray());
    assert.equal(bytes.length, file.size);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
  }

  console.log("MinIO worker pipeline integration passed: quarantine download -> ZIP inspection -> clean scan -> immutable inspected objects -> preview_ready state.");

  const rejectedVersionId = "123e4567-e89b-42d3-a456-426614174002";
  const rejectedArchive = makeZip([
    { name: "nested/index.html", body: "<!doctype html><title>nested only</title>" }
  ]);
  await client.send(new PutObjectCommand({
    Bucket: quarantineBucket,
    Key: "quarantine/invalid-build.zip",
    Body: rejectedArchive,
    ContentType: "application/zip"
  }));

  const rejectedSupabase = fakeSupabase(
    rejectedVersionId,
    rejectedArchive,
    "quarantine/invalid-build.zip"
  );
  const rejectedWorker = createInspectionWorker({
    supabase: rejectedSupabase,
    s3: client,
    quarantineBucket,
    inspectedBucket,
    limits: { ...DEFAULT_LIMITS, maxArchiveBytes: 1024 * 1024 },
    malwareScanner
  });
  const rejected = await rejectedWorker.runOnce();

  assert.equal(rejected.status, "quarantined");
  assert.match(rejected.reason, /root_index_html_missing/);
  assert.equal(rejectedSupabase.state.update.status, "quarantined");
  assert.equal(rejectedSupabase.state.update.scan_report.status, "rejected");

  const inspectedObjects = await client.send(new ListObjectsV2Command({
    Bucket: inspectedBucket,
    Prefix: "games/" + gameId + "/versions/" + rejectedVersionId + "/"
  }));
  assert.equal(
    inspectedObjects.Contents?.length ?? 0,
    0,
    "invalid archives must never be promoted into inspected preview storage"
  );

  console.log("MinIO rejection integration passed: invalid ZIP remains quarantined and creates no inspected preview objects.");
} finally {
  for (const Bucket of [quarantineBucket, inspectedBucket]) {
    try {
      const listed = await client.send(new (await import("@aws-sdk/client-s3")).ListObjectsV2Command({ Bucket }));
      const keys = (listed.Contents || []).map(({ Key }) => ({ Key }));
      if (keys.length) await client.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: keys, Quiet: true } }));
      await client.send(new DeleteBucketCommand({ Bucket }));
    } catch { /* Preserve the primary integration-test failure. */ }
  }
  client.destroy();
}
