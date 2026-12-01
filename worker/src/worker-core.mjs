import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  downloadQuarantineObject,
  inspectArchive,
  uploadInspectedFiles
} from "./archive-inspector.mjs";

export function createInspectionWorker({ supabase, s3, quarantineBucket, inspectedBucket, limits }) {
  if (!supabase || !s3 || !quarantineBucket || !inspectedBucket || !limits) {
    throw new Error("inspection_worker_dependencies_required");
  }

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
      return { status: "preview_ready", versionId: version.version_id };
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
