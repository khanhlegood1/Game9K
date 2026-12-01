import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import { startWorkerHeartbeat } from "./heartbeat.mjs";
import {
  DEFAULT_LIMITS
} from "./archive-policy.mjs";
import {
  downloadQuarantineObject,
  inspectArchive,
  uploadInspectedFiles
} from "./archive-inspector.mjs";

const stopHeartbeat = startWorkerHeartbeat(path.join(tmpdir(), "game9k-worker-health"));

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error("Missing worker environment variable: " + name);
  return value;
}

function positiveInteger(name, fallback) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error("Invalid worker limit: " + name);
  return value;
}

const accountId = requiredEnv("R2_ACCOUNT_ID");
const endpoint = process.env.R2_ENDPOINT || "https://" + accountId + ".r2.cloudflarestorage.com";
const endpointUrl = new URL(endpoint);
if (endpointUrl.protocol !== "https:" || endpointUrl.username || endpointUrl.password || endpointUrl.pathname !== "/") {
  throw new Error("R2_ENDPOINT must be a trusted HTTPS origin without a path.");
}
const supabase = createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false }
});
const s3 = new S3Client({
  region: "auto",
  endpoint,
  credentials: {
    accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY")
  },
  forcePathStyle: true
});
const quarantineBucket = requiredEnv("R2_BUCKET_QUARANTINE");
const inspectedBucket = requiredEnv("R2_BUCKET_INSPECTED");
const limits = {
  maxArchiveBytes: positiveInteger("WORKER_MAX_ARCHIVE_BYTES", DEFAULT_LIMITS.maxArchiveBytes),
  maxExtractedBytes: positiveInteger("WORKER_MAX_EXTRACTED_BYTES", DEFAULT_LIMITS.maxExtractedBytes),
  maxEntries: positiveInteger("WORKER_MAX_ENTRIES", DEFAULT_LIMITS.maxEntries),
  maxFileBytes: positiveInteger("WORKER_MAX_FILE_BYTES", DEFAULT_LIMITS.maxFileBytes),
  maxCompressionRatio: positiveInteger("WORKER_MAX_COMPRESSION_RATIO", DEFAULT_LIMITS.maxCompressionRatio)
};

async function claimNextVersion() {
  const { data, error } = await supabase.rpc("claim_next_upload_for_inspection");
  if (error) throw error;
  return Array.isArray(data) && data.length > 0 ? data[0] : null;
}

async function setVersionResult(versionId, values) {
  const { data, error } = await supabase.from("game_versions")
    .update(values)
    .eq("id", versionId)
    .eq("status", "scanning")
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("version_scan_lease_lost");
}

async function processVersion(version) {
  const workDir = await mkdtemp(path.join(tmpdir(), "game9k-worker-"));
  const archivePath = path.join(workDir, "build.zip");
  let extraction = null;
  try {
    const expectedBytes = Number(version.upload_expected_size_bytes);
    if (!Number.isSafeInteger(expectedBytes) || expectedBytes < 1 ||
        expectedBytes > limits.maxArchiveBytes) {
      throw new Error("archive_size_limit_exceeded");
    }
    const downloaded = await downloadQuarantineObject(
      s3,
      quarantineBucket,
      version.original_object_key,
      expectedBytes,
      archivePath,
      limits.maxArchiveBytes
    );
    extraction = await inspectArchive(archivePath, { limits });
    const prefix = "games/" + version.game_id + "/versions/" + version.version_id + "/";
    await uploadInspectedFiles(s3, inspectedBucket, prefix, extraction.tempRoot, extraction.manifest);

    await setVersionResult(version.version_id, {
      status: "preview_ready",
      original_sha256: downloaded.sha256,
      inspected_object_key: prefix,
      manifest: { schema_version: 1, files: extraction.manifest },
      scan_report: {
        status: "passed",
        checks: ["archive_size", "zip_structure", "path_safety", "entry_limits", "symlink_rejection", "encryption_rejection", "root_index_html", "per_file_sha256", "per_file_crc32"],
        archive_bytes: downloaded.bytes,
        extracted_bytes: extraction.totalBytes,
        entry_count: extraction.entryCount,
        file_count: extraction.manifest.length,
        archive_sha256: downloaded.sha256,
        malware_scan: "not_configured"
      }
    });
    process.stdout.write(JSON.stringify({ event: "inspection_passed", versionId: version.version_id }) + "\n");
  } catch (error) {
    const message = error instanceof Error ? error.message : "inspection_failed";
    const cleanupErrors = Array.isArray(error?.cleanupErrors)
      ? error.cleanupErrors.map((item) => item instanceof Error ? item.message.slice(0, 240) : "cleanup_failed")
      : [];
    try {
      await setVersionResult(version.version_id, {
        status: "quarantined",
        scan_report: {
          status: "rejected",
          reason: message.slice(0, 240),
          ...(cleanupErrors.length ? { cleanup_errors: cleanupErrors } : {}),
          malware_scan: "not_configured"
        }
      });
    } catch (persistError) {
      process.stderr.write(JSON.stringify({
        event: "inspection_result_persist_failed",
        versionId: version.version_id,
        error: persistError instanceof Error ? persistError.message : "unknown"
      }) + "\n");
      throw persistError;
    }
    process.stdout.write(JSON.stringify({
      event: "inspection_rejected",
      versionId: version.version_id,
      reason: message,
      ...(cleanupErrors.length ? { cleanupErrors } : {})
    }) + "\n");
  } finally {
    if (extraction?.tempRoot) await rm(extraction.tempRoot, { recursive: true, force: true });
    await rm(workDir, { recursive: true, force: true });
  }
}

async function main() {
  const once = process.argv.includes("--once");
  const pollInterval = positiveInteger("WORKER_POLL_INTERVAL_MS", 5000);
  do {
    const version = await claimNextVersion();
    if (version) {
      await processVersion(version);
    } else if (!once) {
      await new Promise((resolve) => setTimeout(resolve, pollInterval));
    }
  } while (!once);
}

main().catch((error) => {
  process.stderr.write("GAME9K inspection worker failed: " + (error instanceof Error ? error.message : "unknown") + "\n");
  stopHeartbeat();
  process.exitCode = 1;
});
