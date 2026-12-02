import "server-only";

const encoder = new TextEncoder();
const algorithm = "AWS4-HMAC-SHA256";
const service = "s3";
const region = process.env.R2_REGION || "auto";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error("Missing server environment variable: " + name);
  return value;
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmac(key: ArrayBuffer | Uint8Array<ArrayBuffer>, value: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", imported, encoder.encode(value));
}

async function sha256(value: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase());
}

function canonicalQuery(entries: Array<[string, string]>): string {
  return entries.map(([key, value]) => [encodeRfc3986(key), encodeRfc3986(value)] as const)
    .sort(([ak, av], [bk, bv]) => ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0)
    .map(([key, value]) => key + "=" + value).join("&");
}

function requestConfig(objectKey: string) {
  const accountId = requiredEnv("R2_ACCOUNT_ID");
  const bucket = requiredEnv("R2_BUCKET_QUARANTINE");
  const endpoint = process.env.R2_ENDPOINT || "https://" + accountId + ".r2.cloudflarestorage.com";
  const base = new URL(endpoint);
  const localHttpAllowed = process.env.R2_ALLOW_LOCAL_HTTP === "true"
    && process.env.NODE_ENV !== "production"
    && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if ((base.protocol !== "https:" && !(base.protocol === "http:" && localHttpAllowed))
    || base.username || base.password || base.pathname !== "/") {
    throw new Error("R2 endpoint must be HTTPS; HTTP is allowed only for an explicitly enabled loopback test endpoint.");
  }
  const path = "/" + [bucket, ...objectKey.split("/")].map(encodeRfc3986).join("/");
  return { base, path, url: base.origin + path, accessKey: requiredEnv("R2_ACCESS_KEY_ID"), secretKey: requiredEnv("R2_SECRET_ACCESS_KEY") };
}

async function signingKey(secret: string, date: string): Promise<ArrayBuffer> {
  const dateKey = await hmac(encoder.encode("AWS4" + secret), date);
  const regionKey = await hmac(dateKey, region);
  const serviceKey = await hmac(regionKey, service);
  return hmac(serviceKey, "aws4_request");
}

export async function createPresignedPutUrl(objectKey: string): Promise<string> {
  const config = requestConfig(objectKey);
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const scope = date + "/" + region + "/" + service + "/aws4_request";
  const params: Array<[string, string]> = [
    ["X-Amz-Algorithm", algorithm],
    ["X-Amz-Credential", config.accessKey + "/" + scope],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", "900"],
    ["X-Amz-SignedHeaders", "content-type;host"]
  ];
  const query = canonicalQuery(params);
  const canonicalHeaders = "content-type:application/zip\nhost:" + config.base.host;
  const canonicalRequest = ["PUT", config.path, query, canonicalHeaders, "content-type;host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = [algorithm, amzDate, scope, await sha256(canonicalRequest)].join("\n");
  const signature = hex(await hmac(await signingKey(config.secretKey, date), stringToSign));
  return config.url + "?" + query + "&X-Amz-Signature=" + signature;
}

export async function headR2Object(objectKey: string): Promise<{ exists: boolean; size: number | null }> {
  const config = requestConfig(objectKey);
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const scope = date + "/" + region + "/" + service + "/aws4_request";
  const payloadHash = "UNSIGNED-PAYLOAD";
  const canonicalHeaders = "host:" + config.base.host
    + "\nx-amz-content-sha256:" + payloadHash
    + "\nx-amz-date:" + amzDate;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["HEAD", config.path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const stringToSign = [algorithm, amzDate, scope, await sha256(canonicalRequest)].join("\n");
  const signature = hex(await hmac(await signingKey(config.secretKey, date), stringToSign));
  const authorization = algorithm + " Credential=" + config.accessKey + "/" + scope
    + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;
  const response = await fetch(config.url, {
    method: "HEAD",
    headers: { authorization, "x-amz-date": amzDate, "x-amz-content-sha256": payloadHash },
    cache: "no-store",
    redirect: "error"
  });
  if (response.status === 404) return { exists: false, size: null };
  if (!response.ok) throw new Error("R2 HEAD failed with status " + response.status + ".");
  const size = Number(response.headers.get("content-length"));
  return { exists: true, size: Number.isSafeInteger(size) ? size : null };
}
