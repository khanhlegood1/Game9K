import { createHash } from "node:crypto";
import { constants, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, open, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";
import { createCrc32 } from "./crc32.mjs";
import {
  createPathRegistry,
  DEFAULT_LIMITS,
  normalizeArchivePath,
  validateEntryMetadata
} from "./archive-policy.mjs";

function openZip(filePath) {
  return new Promise((resolve, reject) => {
    yauzl.open(filePath, {
      lazyEntries: true,
      decodeStrings: true,
      validateEntrySizes: true,
      strictFileNames: true
    }, (error, zipfile) => error ? reject(error) : resolve(zipfile));
  });
}

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".wasm": "application/wasm",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf"
  };
  return types[ext] || "application/octet-stream";
}

async function extractEntry(zipfile, entry, destination, expectedSize) {
  const parent = path.dirname(destination);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const readStream = await new Promise((resolve, reject) => {
    zipfile.openReadStream(entry, (error, stream) => error ? reject(error) : resolve(stream));
  });
  const hash = createHash("sha256");
  const crc = createCrc32();
  let bytes = 0;
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > expectedSize) {
        callback(new Error("entry_stream_exceeded_declared_size"));
        return;
      }
      hash.update(chunk);
      crc.update(chunk);
      callback(null, chunk);
    }
  });

  try {
    await pipeline(
      readStream,
      meter,
      createWriteStream(destination, { flags: "wx", mode: 0o600 })
    );
  } catch (error) {
    await rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
  if (bytes !== expectedSize) {
    await rm(destination, { force: true });
    throw new Error("entry_size_mismatch");
  }
  if (crc.digest() !== (Number(entry.crc32) >>> 0)) {
    await rm(destination, { force: true });
    throw new Error("entry_crc_mismatch");
  }
  return { bytes, sha256: hash.digest("hex") };
}

export async function inspectArchive(archivePath, options = {}) {
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const archiveStat = await stat(archivePath);
  if (archiveStat.size > limits.maxArchiveBytes) throw new Error("archive_size_limit_exceeded");
  const tempRoot = await mkdtemp(path.join(tmpdir(), "game9k-inspect-"));
  const registry = createPathRegistry();
  const manifest = [];
  let entryCount = 0;
  let totalBytes = 0;
  let rootIndexFound = false;

  try {
    const zipfile = await openZip(archivePath);
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        try { zipfile.close(); } catch {}
        reject(error);
      };

      zipfile.on("error", fail);
      zipfile.on("end", () => {
        if (settled) return;
        settled = true;
        resolve();
      });
      zipfile.on("entry", async (entry) => {
        if (settled) return;
        try {
          entryCount += 1;
          if (entryCount > limits.maxEntries) throw new Error("entry_count_limit_exceeded");

          const normalized = normalizeArchivePath(entry.fileName);
          const { compressedSize, uncompressedSize } = validateEntryMetadata(entry, limits);
          if (normalized.isDirectory && uncompressedSize !== 0) {
            throw new Error("directory_entry_contains_data");
          }
          registry.add(normalized.path);

          const destination = path.join(tempRoot, ...normalized.path.split("/"));
          const relative = path.relative(tempRoot, destination);
          if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("extraction_path_escape");

          if (normalized.isDirectory) {
            await mkdir(destination, { recursive: true, mode: 0o700 });
          } else {
            totalBytes += uncompressedSize;
            if (totalBytes > limits.maxExtractedBytes) throw new Error("total_extracted_size_limit_exceeded");
            const result = await extractEntry(zipfile, entry, destination, uncompressedSize);
            if (normalized.path === "index.html") rootIndexFound = true;
            manifest.push({
              path: normalized.path,
              size: result.bytes,
              sha256: result.sha256,
              content_type: contentTypeFor(normalized.path),
              compressed_size: compressedSize
            });
          }
          zipfile.readEntry();
        } catch (error) {
          fail(error);
        }
      });
      zipfile.readEntry();
    });

    if (!rootIndexFound) throw new Error("root_index_html_missing");
    manifest.sort((a, b) => a.path.localeCompare(b.path));
    return { tempRoot, manifest, totalBytes, entryCount };
  } catch (error) {
    await rm(tempRoot, { recursive: true, force: true });
    throw error;
  }
}

export async function downloadQuarantineObject(s3, bucket, key, expectedBytes, destination, maxBytes) {
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!response.Body) throw new Error("quarantine_object_body_missing");
  if (Number(response.ContentLength) !== expectedBytes) throw new Error("quarantine_object_size_mismatch");

  const hash = createHash("sha256");
  let bytes = 0;
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > maxBytes || bytes > expectedBytes) {
        callback(new Error("archive_download_size_limit_exceeded"));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    }
  });
  try {
    await pipeline(response.Body, meter, createWriteStream(destination, { flags: "wx", mode: 0o600 }));
    if (bytes !== expectedBytes) throw new Error("archive_download_size_mismatch");
    return { bytes, sha256: hash.digest("hex") };
  } catch (error) {
    await rm(destination, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function uploadInspectedFiles(s3, bucket, prefix, tempRoot, manifest, shouldContinue = () => {}) {
  const { DeleteObjectsCommand, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const uploadedKeys = [];
  try {
    for (const file of manifest) {
      shouldContinue();
      const fullPath = path.join(tempRoot, ...file.path.split("/"));
      let handle;
      let body;
      try {
        handle = await open(fullPath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
        const fileStat = await handle.stat();
        if (!fileStat.isFile() || fileStat.size !== file.size) {
          throw new Error("extracted_file_changed");
        }
        body = await handle.readFile();
      } finally {
        await handle?.close();
      }
      const actualSha256 = createHash("sha256").update(body).digest("hex");
      if (!/^[a-f0-9]{64}$/.test(file.sha256 || "") || actualSha256 !== file.sha256) {
        throw new Error("extracted_file_integrity_mismatch");
      }
      const key = prefix + file.path;
      await s3.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentLength: body.length,
        ContentType: file.content_type,
        Metadata: { sha256: actualSha256 }
      }));
      uploadedKeys.push(key);
      shouldContinue();
    }
  } catch (error) {
    const uploadError = error instanceof Error ? error : new Error(String(error));
    const cleanupErrors = [];
    for (let offset = 0; offset < uploadedKeys.length; offset += 1000) {
      const keys = uploadedKeys.slice(offset, offset + 1000);
      try {
        const result = await s3.send(new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true }
        }));
        if (result?.Errors?.length) {
          cleanupErrors.push(new Error("r2_partial_upload_cleanup_incomplete"));
        }
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError instanceof Error ? cleanupError : new Error(String(cleanupError)));
      }
    }
    if (cleanupErrors.length) uploadError.cleanupErrors = cleanupErrors;
    throw uploadError;
  }
}
