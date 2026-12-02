import "server-only";
import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error("Missing server environment variable: " + name);
  return value;
}

function storageConfig() {
  const accountId = requiredEnv("R2_ACCOUNT_ID");
  const bucket = requiredEnv("R2_BUCKET_QUARANTINE");
  const endpoint = process.env.R2_ENDPOINT || "https://" + accountId + ".r2.cloudflarestorage.com";
  const base = new URL(endpoint);
  const localHttpAllowed = process.env.R2_ALLOW_LOCAL_HTTP === "true"
    && process.env.NODE_ENV !== "production"
    && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if ((base.protocol !== "https:" && !(base.protocol === "http:" && localHttpAllowed))
    || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("R2 endpoint must be HTTPS; HTTP is allowed only for an explicitly enabled loopback test endpoint.");
  }
  const client = new S3Client({
    region: process.env.R2_REGION || "auto",
    endpoint: base.origin,
    forcePathStyle: true,
    credentials: {
      accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
      secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY")
    }
  });
  return { client, bucket };
}

export async function createPresignedPutUrl(objectKey: string): Promise<string> {
  const { client, bucket } = storageConfig();
  return getSignedUrl(client, new PutObjectCommand({
    Bucket: bucket,
    Key: objectKey,
    ContentType: "application/zip"
  }), { expiresIn: 900 });
}

export async function headR2Object(objectKey: string): Promise<{ exists: boolean; size: number | null }> {
  const { client, bucket } = storageConfig();
  try {
    const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey }));
    const size = result.ContentLength;
    return { exists: true, size: typeof size === "number" && Number.isSafeInteger(size) ? size : null };
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    const name = (error as { name?: string })?.name;
    if (status === 404 || name === "NotFound" || name === "NoSuchKey") return { exists: false, size: null };
    throw new Error("R2 HEAD failed: " + (name || "unknown error"));
  }
}
