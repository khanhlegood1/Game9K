import { S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { hostname, tmpdir } from "node:os";
import { startWorkerHeartbeat } from "./heartbeat.mjs";
import { DEFAULT_LIMITS } from "./archive-policy.mjs";
import { createInspectionWorker } from "./worker-core.mjs";
import { createClamdScanner } from "./clamd-scanner.mjs";
import { resolveMalwareScanMode } from "./malware-scan-config.mjs";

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
const localHttpAllowed = process.env.R2_ALLOW_LOCAL_HTTP === "true"
  && process.env.NODE_ENV !== "production"
  && ["localhost", "127.0.0.1", "[::1]"].includes(endpointUrl.hostname);
if ((endpointUrl.protocol !== "https:" && !(endpointUrl.protocol === "http:" && localHttpAllowed))
  || endpointUrl.username || endpointUrl.password || endpointUrl.pathname !== "/") {
  throw new Error("R2_ENDPOINT must be HTTPS; HTTP is allowed only for an explicitly enabled loopback test endpoint.");
}
const supabase = createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false }
});
const s3 = new S3Client({
  region: process.env.R2_REGION || "auto",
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

const malwareScanMode = resolveMalwareScanMode({
  nodeEnv: process.env.NODE_ENV,
  configuredMode: process.env.MALWARE_SCAN_MODE
});
const malwareScanner = malwareScanMode === "clamd"
  ? createClamdScanner({
      host: process.env.CLAMD_HOST || "clamav",
      port: positiveInteger("CLAMD_PORT", 3310),
      timeoutMs: positiveInteger("CLAMD_TIMEOUT_MS", 120000)
    })
  : null;

const worker = createInspectionWorker({
  supabase, s3, quarantineBucket, inspectedBucket, limits, malwareScanner
});

const workerInstanceId = process.env.WORKER_INSTANCE_ID || hostname();
const stopHeartbeat = startWorkerHeartbeat(
  path.join(tmpdir(), "game9k-worker-health"),
  15_000,
  async () => {
    const { error } = await supabase.rpc("record_zip_worker_heartbeat", {
      p_worker_id: workerInstanceId,
      p_metadata: { node: process.version, app: "game9k-zip-worker" }
    });
    if (error) {
      process.stderr.write(JSON.stringify({
        event: "worker_heartbeat_failed",
        workerId: workerInstanceId,
        code: error.code || "unknown"
      }) + "\n");
    }
  }
);

async function main() {
  const once = process.argv.includes("--once");
  const pollInterval = positiveInteger("WORKER_POLL_INTERVAL_MS", 5000);
  do {
    const result = await worker.runOnce();
    if (result.status === "preview_ready") {
      process.stdout.write(JSON.stringify({ event: "inspection_passed", versionId: result.versionId }) + "\n");
    } else if (result.status === "quarantined") {
      process.stdout.write(JSON.stringify({
        event: "inspection_rejected",
        versionId: result.versionId,
        reason: result.reason,
        ...(result.cleanupErrors?.length ? { cleanupErrors: result.cleanupErrors } : {})
      }) + "\n");
    } else if (result.status === "retry_scheduled") {
      process.stdout.write(JSON.stringify({
        event: "inspection_retry_scheduled",
        versionId: result.versionId,
        reason: result.reason,
        retryAt: result.retryAt,
        retryDelaySeconds: result.retryDelaySeconds
      }) + "\n");
    } else if (!once) {
      await new Promise((resolve) => setTimeout(resolve, pollInterval));
    }
  } while (!once);
}

main()
  .catch((error) => {
    process.stderr.write("GAME9K inspection worker failed: " + (error instanceof Error ? error.message : "unknown") + "\n");
    process.exitCode = 1;
  })
  .finally(async () => {
    await stopHeartbeat();
    s3.destroy();
  });
