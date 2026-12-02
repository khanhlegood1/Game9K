import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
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

const pgContainer = process.env.PG_CONTAINER;

function sqlLiteral(value) {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

function sqlValue(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return sqlLiteral(JSON.stringify(value)) + "::jsonb";
  return sqlLiteral(value);
}

function runPostgres(sql) {
  if (!pgContainer) throw new Error("PG_CONTAINER is required for the PostgreSQL-backed worker integration");
  return execFileSync("docker", [
    "exec", "-i", pgContainer, "psql", "-X", "-qAt",
    "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "game9k_test"
  ], { input: sql, encoding: "utf8" }).trim();
}

function seedUpload({ gameId, versionId, objectKey, archive, slug }) {
  const ownerId = "123e4567-e89b-42d3-a456-426614174099";
  runPostgres(`
    insert into auth.users (id) values (${sqlLiteral(ownerId)}) on conflict (id) do nothing;
    insert into public.user_roles (user_id, role)
      values (${sqlLiteral(ownerId)}, 'developer') on conflict do nothing;
    insert into public.games (id, owner_id, slug, title, status)
      values (${sqlLiteral(gameId)}, ${sqlLiteral(ownerId)}, ${sqlLiteral(slug)}, 'Worker integration fixture', 'draft');
    insert into public.game_versions (
      id, game_id, version_number, status, original_object_key,
      original_filename, upload_expected_size_bytes, upload_expires_at
    ) values (
      ${sqlLiteral(versionId)}, ${sqlLiteral(gameId)}, 1, 'upload_pending',
      ${sqlLiteral(objectKey)}, 'build.zip', ${archive.length}, now() + interval '15 minutes'
    );
    select * from public.finalize_game_upload(${sqlLiteral(versionId)});
  `);
}

function readVersion(versionId) {
  const row = runPostgres(`select to_jsonb(gv)::text from public.game_versions gv where gv.id = ${sqlLiteral(versionId)};`);
  if (!row) throw new Error("integration_version_not_found:" + versionId);
  return JSON.parse(row);
}

function createPostgresSupabase() {
  const state = { renewals: 0 };
  return {
    state,
    async rpc(name, args = {}) {
      if (name === "claim_next_upload_for_inspection") {
        const output = runPostgres("select coalesce(json_agg(to_jsonb(claimed)), '[]'::json)::text from public.claim_next_upload_for_inspection() as claimed;");
        return { data: JSON.parse(output), error: null };
      }
      if (name === "renew_upload_inspection_lease") {
        const output = runPostgres(`select public.renew_upload_inspection_lease(
          ${sqlLiteral(args.p_version_id)}::uuid,
          ${sqlLiteral(args.p_lease_token)}::uuid,
          ${Number(args.p_lease_seconds || 300)}
        )::text;`);
        if (output !== "true" && output !== "false") {
          throw new Error("unexpected_postgres_lease_boolean:" + output);
        }
        state.renewals += 1;
        return { data: output === "true", error: null };
      }
      if (name === "schedule_upload_inspection_retry") {
        const output = runPostgres(`select coalesce(json_agg(to_jsonb(retry_result)), '[]'::json)::text
          from public.schedule_upload_inspection_retry(
            ${sqlLiteral(args.p_version_id)}::uuid,
            ${sqlLiteral(args.p_lease_token)}::uuid,
            ${sqlLiteral(args.p_reason)}
          ) as retry_result;`);
        return { data: JSON.parse(output), error: null };
      }
      throw new Error("unexpected_postgres_rpc:" + name);
    },
    from(table) {
      if (table !== "game_versions") throw new Error("unexpected_postgres_table:" + table);
      let values = null;
      const filters = {};
      let selected = "*";
      const query = {
        update(input) { values = input; return query; },
        select(columns = "*") { selected = columns; return query; },
        eq(column, value) {
          if (!["id", "status", "scan_lease_token"].includes(column)) throw new Error("unsafe_postgres_filter:" + column);
          filters[column] = value;
          return query;
        },
        async maybeSingle() {
          const where = Object.entries(filters).map(([key, value]) => `gv.${key} = ${sqlValue(value)}`).join(" and ");
          const predicate = where ? " where " + where : "";
          if (values) {
            const allowed = new Set(["status", "scan_lease_token", "scan_lease_expires_at", "original_sha256", "inspected_object_key", "manifest", "scan_report", "scan_next_attempt_at", "scan_attempts", "scan_started_at"]);
            const assignments = Object.entries(values).map(([key, value]) => {
              if (!allowed.has(key)) throw new Error("unsafe_postgres_update:" + key);
              return `${key} = ${sqlValue(value)}`;
            }).join(", ");
            const output = runPostgres(`update public.game_versions gv set ${assignments}${predicate} returning to_jsonb(gv)::text;`);
            return { data: output ? JSON.parse(output) : null, error: null };
          }
          const output = runPostgres(`select to_jsonb(gv)::text from public.game_versions gv${predicate} limit 1;`);
          return { data: output ? JSON.parse(output) : null, error: null };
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

  seedUpload({ gameId, versionId, objectKey: "quarantine/build.zip", archive, slug: "worker-integration-clean" });
  const supabase = createPostgresSupabase();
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
  const cleanVersion = readVersion(versionId);
  assert.equal(supabase.state.renewals, 1);
  assert.equal(cleanVersion.status, "preview_ready");
  assert.equal(cleanVersion.scan_report.malware_scan, "clean");
  assert.equal(cleanVersion.original_sha256, createHash("sha256").update(archive).digest("hex"));
  assert.equal(cleanVersion.manifest.files.length, 2);

  for (const file of cleanVersion.manifest.files) {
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

  const rejectedGameId = "123e4567-e89b-42d3-a456-426614174003";
  seedUpload({ gameId: rejectedGameId, versionId: rejectedVersionId, objectKey: "quarantine/invalid-build.zip", archive: rejectedArchive, slug: "worker-integration-invalid" });
  const rejectedSupabase = createPostgresSupabase();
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
  const rejectedVersion = readVersion(rejectedVersionId);
  assert.equal(rejectedVersion.status, "quarantined");
  assert.equal(rejectedVersion.scan_report.status, "rejected");

  const inspectedObjects = await client.send(new ListObjectsV2Command({
    Bucket: inspectedBucket,
    Prefix: "games/" + rejectedGameId + "/versions/" + rejectedVersionId + "/"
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
