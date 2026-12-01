import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import { reconcileInspectedObjects } from "./r2-reconcile-core.mjs";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error("Missing environment variable: " + name);
  return value;
}

const accountId = required("R2_ACCOUNT_ID");
const endpoint = process.env.R2_ENDPOINT || "https://" + accountId + ".r2.cloudflarestorage.com";
const endpointUrl = new URL(endpoint);
if (endpointUrl.protocol !== "https:" || endpointUrl.username || endpointUrl.password || endpointUrl.pathname !== "/") {
  throw new Error("R2_ENDPOINT must be a trusted HTTPS origin without a path.");
}
const bucket = required("R2_BUCKET_INSPECTED");
const s3 = new S3Client({
  region: "auto",
  endpoint,
  credentials: {
    accessKeyId: required("R2_ACCESS_KEY_ID"),
    secretAccessKey: required("R2_SECRET_ACCESS_KEY")
  },
  forcePathStyle: true
});
const supabase = createClient(required("SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false }
});

const graceDays = Number(process.env.R2_GC_GRACE_DAYS || "1");
if (!Number.isSafeInteger(graceDays) || graceDays < 1 || graceDays > 365) {
  throw new Error("R2_GC_GRACE_DAYS must be an integer from 1 to 365.");
}

const report = await reconcileInspectedObjects({
  graceMs: graceDays * 24 * 60 * 60 * 1000,
  apply: process.env.R2_GC_APPLY === "true",
  listObjects: async ({ continuationToken, maxKeys }) => {
    const response = await s3.send(new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: "games/",
      MaxKeys: maxKeys,
      ...(continuationToken ? { ContinuationToken: continuationToken } : {})
    }));
    return {
      objects: (response.Contents || []).map((item) => ({
        key: item.Key,
        lastModified: item.LastModified
      })),
      isTruncated: Boolean(response.IsTruncated),
      nextToken: response.NextContinuationToken
    };
  },
  lookupVersion: async (versionId) => {
    const { data, error } = await supabase.from("game_versions")
      .select("id, game_id, status, inspected_object_key")
      .eq("id", versionId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },
  deleteObjects: async (keys) => {
    const response = await s3.send(new DeleteObjectsCommand({
      Bucket: bucket,
      Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true }
    }));
    return { errors: response.Errors || [] };
  }
});

process.stdout.write(JSON.stringify({
  event: "r2_orphan_reconciliation_complete",
  ...report,
  candidates: report.candidates.slice(0, 100)
}) + "\n");
