import test from "node:test";
import assert from "node:assert/strict";
import {
  createPathRegistry,
  DEFAULT_LIMITS,
  normalizeArchivePath,
  validateEntryMetadata
} from "../src/archive-policy.mjs";

test("accepts normal nested paths and root index", () => {
  assert.deepEqual(normalizeArchivePath("index.html"), { path: "index.html", isDirectory: false });
  assert.deepEqual(normalizeArchivePath("assets/app.js"), { path: "assets/app.js", isDirectory: false });
  assert.deepEqual(normalizeArchivePath("assets/"), { path: "assets", isDirectory: true });
});

test("rejects traversal, absolute, drive, backslash and control paths", () => {
  for (const name of ["../index.html", "assets/../../evil.js", "/etc/passwd", "C:/evil.js", "assets\\evil.js", "bad\u0000name"]) {
    assert.throws(() => normalizeArchivePath(name));
  }
});

test("rejects case-insensitive and unicode-normalized duplicate paths", () => {
  const registry = createPathRegistry();
  registry.add("Assets/App.js");
  assert.throws(() => registry.add("assets/app.js"), /duplicate_normalized_path/);
  const unicode = createPathRegistry();
  unicode.add("caf\u00e9.txt");
  assert.throws(() => unicode.add("cafe\u0301.txt"), /duplicate_normalized_path/);
});

test("rejects encrypted and symlink entries", () => {
  assert.throws(() => validateEntryMetadata({
    generalPurposeBitFlag: 1, compressedSize: 1, uncompressedSize: 1, externalFileAttributes: 0
  }), /encrypted_entry/);
  assert.throws(() => validateEntryMetadata({
    generalPurposeBitFlag: 0, compressionMethod: 8, compressedSize: 1, uncompressedSize: 1,
    externalFileAttributes: 0o120777 << 16
  }), /symlink_entry/);
});

test("rejects oversized entries and extreme compression ratios", () => {
  assert.throws(() => validateEntryMetadata({
    generalPurposeBitFlag: 0, compressionMethod: 8, compressedSize: 1, uncompressedSize: DEFAULT_LIMITS.maxFileBytes + 1,
    externalFileAttributes: 0
  }), /file_size_limit_exceeded/);
  assert.throws(() => validateEntryMetadata({
    generalPurposeBitFlag: 0, compressionMethod: 8, compressedSize: 1024, uncompressedSize: 1024 * 101,
    externalFileAttributes: 0
  }), /compression_ratio_limit_exceeded/);
});

test("rejects malformed entry sizes", () => {
  assert.throws(() => validateEntryMetadata({
    generalPurposeBitFlag: 0, compressionMethod: 8, compressedSize: -1, uncompressedSize: 0, externalFileAttributes: 0
  }), /invalid_entry_size/);
});
