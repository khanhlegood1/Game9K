export const DEFAULT_LIMITS = Object.freeze({
  maxArchiveBytes: 100 * 1024 * 1024,
  maxExtractedBytes: 250 * 1024 * 1024,
  maxEntries: 5000,
  maxFileBytes: 50 * 1024 * 1024,
  maxCompressionRatio: 100
});

export function normalizeArchivePath(rawName) {
  if (typeof rawName !== "string" || rawName.length === 0 || rawName.length > 1024) {
    throw new Error("invalid_entry_path");
  }
  if (rawName.includes("\\") || rawName.includes("\u0000") || /[\u0001-\u001f\u007f]/.test(rawName)) {
    throw new Error("unsafe_entry_path");
  }
  if (rawName.startsWith("/") || /^[a-zA-Z]:/.test(rawName)) {
    throw new Error("absolute_entry_path");
  }

  const isDirectory = rawName.endsWith("/");
  const withoutTrailingSlash = isDirectory ? rawName.slice(0, -1) : rawName;
  const segments = withoutTrailingSlash.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    throw new Error("traversal_entry_path");
  }
  const normalized = segments.join("/").normalize("NFC");
  if (!normalized || normalized.startsWith("../") || normalized === "..") {
    throw new Error("traversal_entry_path");
  }
  return { path: normalized, isDirectory };
}

export function validateEntryMetadata(entry, limits = DEFAULT_LIMITS) {
  const flags = Number(entry.generalPurposeBitFlag || 0);
  if ((flags & 0x1) !== 0) throw new Error("encrypted_entry");
  if ((flags & 0x40) !== 0) throw new Error("strong_encryption_entry");

  const unixMode = (Number(entry.externalFileAttributes || 0) >>> 16) & 0xffff;
  const unixType = unixMode & 0xf000;
  if (unixType === 0xa000) throw new Error("symlink_entry");
  if (unixType !== 0 && unixType !== 0x8000 && unixType !== 0x4000) {
    throw new Error("unsupported_unix_entry_type");
  }
  if (entry.compressionMethod !== 0 && entry.compressionMethod !== 8) {
    throw new Error("unsupported_compression_method");
  }

  const compressedSize = Number(entry.compressedSize);
  const uncompressedSize = Number(entry.uncompressedSize);
  if (!Number.isSafeInteger(compressedSize) || compressedSize < 0 ||
      !Number.isSafeInteger(uncompressedSize) || uncompressedSize < 0) {
    throw new Error("invalid_entry_size");
  }
  if (uncompressedSize > limits.maxFileBytes) throw new Error("file_size_limit_exceeded");
  if (uncompressedSize > 0 && compressedSize === 0) throw new Error("invalid_compression_size");
  if (compressedSize > 0 && uncompressedSize / compressedSize > limits.maxCompressionRatio) {
    throw new Error("compression_ratio_limit_exceeded");
  }
  return { compressedSize, uncompressedSize };
}

export function createPathRegistry() {
  const paths = new Set();
  return {
    add(normalizedPath) {
      const key = normalizedPath.normalize("NFC").toLocaleLowerCase("en-US");
      if (paths.has(key)) throw new Error("duplicate_normalized_path");
      paths.add(key);
    }
  };
}
