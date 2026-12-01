import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  downloadQuarantineObject,
  inspectArchive,
  uploadInspectedFiles
} from "./archive-inspector.mjs";

const LEASE_RENEW_INTERVAL_MS = 60_000;
const LEASE_SECONDS = 300;
const RETRY_BASE_SECONDS = 30;
const RETRY_MAX_SECONDS = 900;

function isTransientInspectionError(error) {
  const pending = [error];
  const seen = new Set();
  while (pending.length) {
    const current = pending.shift();
    if (!current || typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    if (current.$retryable) return true;
    const status = Number(current.$metadata?.httpStatusCode ?? current.status ?? current.statusCode);
    if (status === 408 || status === 425 || status === 429 || status >= 500) return true;
    const code = String(current.code ?? current.name ?? "").toUpperCase();
    if (/^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|EPIPE|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_SOCKET|TIMEOUTERROR)$/.test(code)) return true;
    if (current.cause) pending.push(current.cause);
  }
  return false;
}

function retryDelaySeconds(attempts) {
  return Math.min(RETRY_MAX_SECONDS, RETRY_BASE_SECONDS * (2 ** Math.max(0, attempts - 1)));
}

export function createInspectionWorker({ supabase, s3, quarantineBucket, inspectedBucket, limits, malwareScanner = null }) {
  if (!supabase || !s3 || !quarantineBucket || !inspectedBucket || !limits) {
    throw new Error("inspection_worker_dependencies_required");
  }

  async function claimNextVersion() {
    const { data, error } = await supabase.rpc("claim_next_upload_for_inspection");
    if (error) throw error;
    return Array.isArray(data) && data.length > 0 ? data[0] : null;
  }

  async function renewLease(version) {
    const { data, error } = await supabase.rpc("renew_upload_inspection_lease", {
      p_version_id: version.version_id,
      p_lease_token: version.scan_lease_token,
      p_lease_seconds: LEASE_SECONDS
    });
    if (error) throw error;
    if (data !== true) throw new Error("version_scan_lease_lost");
  }

  async function scheduleRetry(version, reason) {
    const { data, error } = await supabase.rpc("schedule_upload_inspection_retry", {
      p_version_id: version.version_id,
      p_lease_token: version.scan_lease_token,
      p_reason: reason.slice(0, 240)
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.retry_scheduled) return null;
    return result.retry_at;
  }

  async function setVersionResult(version, values) {
    const { data, error } = await supabase.from("game_versions")
      .update({
        ...values,
        scan_lease_token: null,
        scan_lease_expires_at: null
      })
      .eq("id", version.version_id)
      .eq("status", "scanning")
      .eq("scan_lease_token", version.scan_lease_token)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("version_scan_lease_lost");
  }

  async function processVersion(version) {
    if (!version?.version_id || !version?.scan_lease_token) {
      throw new Error("version_scan_lease_required");
    }
    const workDir = await mkdtemp(path.join(tmpdir(), "game9k-worker-"));
    const archivePath = path.join(workDir, "build.zip");
    let extraction = null;
    let malwareScanStatus = malwareScanner ? "pending" : "not_configured";
    let leaseError = null;
    let renewing = false;
    const leaseTimer = setInterval(async () => {
      if (renewing || leaseError) return;
      renewing = true;
      try {
        await renewLease(version);
      } catch (error) {
        leaseError = error instanceof Error ? error : new Error("version_scan_lease_lost");
      } finally {
        renewing = false;
      }
    }, LEASE_RENEW_INTERVAL_MS);
    leaseTimer.unref?.();

    const assertLease = () => {
      if (leaseError) throw new Error("version_scan_lease_lost", { cause: leaseError });
    };
 
    try {
      await renewLease(version);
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
      assertLease();
      extraction = await inspectArchive(archivePath, { limits });
      assertLease();
      if (malwareScanner) {
        const malwareResult = await malwareScanner({ tempRoot: extraction.tempRoot, manifest: extraction.manifest });
        assertLease();
        if (malwareResult?.status === "infected") {
          malwareScanStatus = "infected";
          throw new Error("malware_detected:" + String(malwareResult.signature || "unknown").slice(0, 160));
        }
        if (malwareResult?.status !== "clean") throw new Error("malware_scan_invalid_result");
        malwareScanStatus = "clean";
      }
      const prefix = "games/" + version.game_id + "/versions/" + version.version_id + "/";
      await uploadInspectedFiles(s3, inspectedBucket, prefix, extraction.tempRoot, extraction.manifest, assertLease);
      assertLease();

      await setVersionResult(version, {
        status: "preview_ready",
        original_sha256: downloaded.sha256,
        inspected_object_key: prefix,
        manifest: { schema_version: 1, files: extraction.manifest },
        scan_report: {
          status: "passed",
          checks: ["archive_size", "zip_structure", "path_safety", "entry_limits", "symlink_rejection", "encryption_rejection", "root_index_html", "per_file_sha256", "per_file_crc32", ...(malwareScanStatus === "clean" ? ["clamav_malware_scan"] : [])],
          archive_bytes: downloaded.bytes,
          extracted_bytes: extraction.totalBytes,
          entry_count: extraction.entryCount,
          file_count: extraction.manifest.length,
          archive_sha256: downloaded.sha256,
          scan_attempts: version.scan_attempts,
          malware_scan: malwareScanStatus
        }
      });
      return { status: "preview_ready", versionId: version.version_id };
    } catch (error) {
      const message = error instanceof Error ? error.message : "inspection_failed";
      const cleanupErrors = Array.isArray(error?.cleanupErrors)
        ? error.cleanupErrors.map((item) => item instanceof Error ? item.message.slice(0, 240) : "cleanup_failed")
        : [];
      // A stale worker must never overwrite the state owned by a newer lease.
      if (leaseError || message === "version_scan_lease_lost") throw error;
      if (isTransientInspectionError(error) && cleanupErrors.length === 0) {
        const retryAt = await scheduleRetry(version, message);
        if (retryAt) {
          return {
            status: "retry_scheduled",
            versionId: version.version_id,
            reason: message,
            retryAt,
            retryDelaySeconds: retryDelaySeconds(version.scan_attempts)
          };
        }
        // The retry RPC returns false when the lease was lost or the attempt budget was exhausted.
        const { data: current, error: readError } = await supabase.from("game_versions")
          .select("status, scan_report")
          .eq("id", version.version_id)
          .maybeSingle();
        if (readError) throw readError;
        if (current?.status === "quarantined") {
          return { status: "quarantined", versionId: version.version_id, reason: message, cleanupErrors };
        }
        throw new Error("version_scan_lease_lost");
      }
      try {
        await setVersionResult(version, {
          status: "quarantined",
          scan_report: {
            status: "rejected",
            reason: message.slice(0, 240),
            scan_attempts: version.scan_attempts,
            ...(cleanupErrors.length ? { cleanup_errors: cleanupErrors } : {}),
            malware_scan: malwareScanStatus
          }
        });
      } catch (persistError) {
        persistError.cause ??= error;
        throw persistError;
      }
      return {
        status: "quarantined",
        versionId: version.version_id,
        reason: message,
        cleanupErrors
      };
    } finally {
      clearInterval(leaseTimer);
      if (extraction?.tempRoot) await rm(extraction.tempRoot, { recursive: true, force: true });
      await rm(workDir, { recursive: true, force: true });
    }
  }

  async function runOnce() {
    const version = await claimNextVersion();
    if (!version) return { status: "idle" };
    return processVersion(version);
  }

  return { claimNextVersion, processVersion, runOnce };
}
