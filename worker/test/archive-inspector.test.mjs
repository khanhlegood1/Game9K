import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCrc32 } from "../src/crc32.mjs";
import { inspectArchive } from "../src/archive-inspector.mjs";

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
    const data = Buffer.from(item.data ?? "", "utf8");
    const method = item.method ?? 8;
    const compressed = method === 0 ? data : deflateRawSync(data);
    const checksum = item.crc32 ?? crc32(data);
    const flags = item.flags ?? 0;
    const unixMode = item.unixMode ?? (item.name.endsWith("/") ? 0o040755 : 0o100644);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((unixMode << 16) >>> 0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const localData = Buffer.concat(localParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localData.length, 16);
  return Buffer.concat([localData, centralDirectory, end]);
}

async function withArchive(t, entries, options) {
  const directory = await mkdtemp(path.join(tmpdir(), "game9k-zip-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archivePath = path.join(directory, "fixture.zip");
  await writeFile(archivePath, makeZip(entries));
  return inspectArchive(archivePath, options);
}

test("inspects a valid HTML5 build and returns a sorted integrity manifest", async (t) => {
  const result = await withArchive(t, [
    { name: "assets/app.js", data: "console.log('game');" },
    { name: "index.html", data: "<!doctype html><title>Game</title>" },
    { name: "assets/", data: "" }
  ]);
  t.after(() => rm(result.tempRoot, { recursive: true, force: true }));
  assert.deepEqual(result.manifest.map((file) => file.path), ["assets/app.js", "index.html"]);
  assert.equal(result.manifest.find((file) => file.path === "index.html").content_type, "text/html; charset=utf-8");
  assert.equal(result.totalBytes, Buffer.byteLength("console.log('game');") + Buffer.byteLength("<!doctype html><title>Game</title>"));
  assert.equal(result.entryCount, 3);
  assert.match(result.manifest[0].sha256, /^[a-f0-9]{64}$/);
});

test("rejects an archive without a root index.html", async (t) => {
  await assert.rejects(
    withArchive(t, [{ name: "game/index.html", data: "<html></html>" }]),
    /root_index_html_missing/
  );
});

test("rejects ZIP path traversal before extraction", async (t) => {
  await assert.rejects(
    withArchive(t, [
      { name: "index.html", data: "<html></html>" },
      { name: "../outside.txt", data: "escape" }
    ]),
    /invalid relative path|traversal_entry_path/
  );
});

test("rejects a symlink entry", async (t) => {
  await assert.rejects(
    withArchive(t, [
      { name: "index.html", data: "<html></html>" },
      { name: "assets/link", data: "target", unixMode: 0o120777 }
    ]),
    /symlink_entry/
  );
});

test("rejects an encrypted entry", async (t) => {
  await assert.rejects(
    withArchive(t, [{ name: "index.html", data: "<html></html>", flags: 1 }]),
    /encrypted_entry/
  );
});

test("enforces archive byte limit before opening the ZIP", async (t) => {
  await assert.rejects(
    withArchive(t, [{ name: "index.html", data: "<html></html>" }], { limits: { maxArchiveBytes: 8 } }),
    /archive_size_limit_exceeded/
  );
});

test("rejects a high compression-ratio archive", async (t) => {
  await assert.rejects(
    withArchive(t, [{ name: "index.html", data: "A".repeat(8192) }], { limits: { maxCompressionRatio: 2 } }),
    /compression_ratio_limit_exceeded/
  );
});

test("rejects duplicate normalized paths in one ZIP", async (t) => {
  await assert.rejects(
    withArchive(t, [
      { name: "index.html", data: "<html></html>" },
      { name: "assets/App.js", data: "one" },
      { name: "assets/app.js", data: "two" }
    ]),
    /duplicate_normalized_path/
  );
});

test("enforces entry-count limits, including directory entries", async (t) => {
  await assert.rejects(
    withArchive(t, [
      { name: "index.html", data: "<html></html>" },
      { name: "assets/", data: "" }
    ], { limits: { maxEntries: 1 } }),
    /entry_count_limit_exceeded/
  );
});

test("enforces total extracted byte limits across files", async (t) => {
  await assert.rejects(
    withArchive(t, [
      { name: "index.html", data: "12345" },
      { name: "assets/data.txt", data: "67890" }
    ], { limits: { maxExtractedBytes: 9 } }),
    /total_extracted_size_limit_exceeded/
  );
});

test("enforces the per-file uncompressed size limit", async (t) => {
  await assert.rejects(
    withArchive(t, [{ name: "index.html", data: "12345" }], { limits: { maxFileBytes: 4 } }),
    /file_size_limit_exceeded/
  );
});

test("rejects unsupported compression methods", async (t) => {
  await assert.rejects(
    withArchive(t, [{ name: "index.html", data: "<html></html>", method: 99 }]),
    /unsupported_compression_method/
  );
});

test("rejects entries with a mismatched CRC32 checksum", async (t) => {
  await assert.rejects(
    withArchive(t, [{
      name: "index.html",
      data: "<html></html>",
      crc32: (crc32(Buffer.from("<html></html>")) ^ 0xffffffff) >>> 0
    }]),
    /entry_crc_mismatch/
  );
});
