const UUID_HEX = /^[0-9a-f]{32}$/;
const SIGNATURE = /^[0-9a-f]{32}$/;
const EXPIRY = /^[0-9]{10}$/;

export function assertIsolatedPreviewDomain(appBaseDomain, previewBaseDomain) {
  const normalize = (value, name) => {
    if (typeof value !== "string") throw new Error(name + "_required");
    const domain = value.trim().toLowerCase().replace(/\\.$/, "");
    if (domain.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$/.test(domain)) {
      throw new Error("invalid_" + name.toLowerCase());
    }
    return domain;
  };
  // APP_BASE_DOMAIN is deliberately an operator-supplied registrable domain.
  // Do not infer public-suffix boundaries (for example, co.uk) in this Worker.
  const app = normalize(appBaseDomain, "APP_BASE_DOMAIN");
  const preview = normalize(previewBaseDomain, "PREVIEW_BASE_DOMAIN");
  if (app === preview || app.endsWith("." + preview) || preview.endsWith("." + app)) {
    throw new Error("preview_domain_must_be_cross_site");
  }
  return { appBaseDomain: app, previewBaseDomain: preview };
}

export function uuidToHex(value) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error("invalid_uuid");
  }
  return value.replace(/-/g, "").toLowerCase();
}

export function hexToUuid(value) {
  if (!UUID_HEX.test(value)) throw new Error("invalid_uuid_label");
  return value.slice(0, 8) + "-" + value.slice(8, 12) + "-" + value.slice(12, 16) + "-" + value.slice(16, 20) + "-" + value.slice(20);
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

export async function createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope = "developer" }) {
  if (!secret || new TextEncoder().encode(secret).length < 32) throw new Error("preview_secret_too_short");
  const { previewBaseDomain } = assertIsolatedPreviewDomain(appBaseDomain, baseDomain);
  const gameHex = uuidToHex(gameId);
  const versionHex = uuidToHex(versionId);
  const expiry = String(expiresAt);
  if (!EXPIRY.test(expiry)) throw new Error("invalid_expiry");
  if (scope !== "developer" && scope !== "reviewer" && scope !== "arena" && scope !== "player") throw new Error("invalid_preview_scope");
  const scopeLabel = scope === "reviewer" ? "r" : scope === "arena" ? "a" : scope === "player" ? "l" : "p";
  const signature = Array.from((await hmac(secret, gameId + "." + versionId + "." + expiry + "." + scopeLabel)).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return "https://g" + gameHex + ".v" + versionHex + ".e" + expiry + "." + scopeLabel + ".s" + signature + "." + previewBaseDomain + "/index.html";
}

export async function verifyPreviewHost(hostname, { baseDomain, appBaseDomain, secret, now = Math.floor(Date.now() / 1000) }) {
  const { previewBaseDomain } = assertIsolatedPreviewDomain(appBaseDomain, baseDomain);
  const suffix = "." + previewBaseDomain;
  const host = hostname.toLowerCase();
  if (!host.endsWith(suffix)) throw new Error("invalid_preview_domain");
  const labels = host.slice(0, -suffix.length).split(".");
  if (labels.length !== 5 || !labels[0].startsWith("g") || !labels[1].startsWith("v") ||
      !labels[2].startsWith("e") || !["p", "r", "a", "l"].includes(labels[3]) || !labels[4].startsWith("s")) throw new Error("invalid_preview_host");
  const gameId = hexToUuid(labels[0].slice(1));
  const versionId = hexToUuid(labels[1].slice(1));
  const expiry = labels[2].slice(1);
  const scopeLabel = labels[3];
  const signature = labels[4].slice(1);
  if (!EXPIRY.test(expiry) || !SIGNATURE.test(signature)) throw new Error("invalid_preview_token");
  const expiresAt = Number(expiry);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + (scopeLabel === "l" ? 30 : 10) * 60) {
    throw new Error("preview_token_expired");
  }
  const expected = (await hmac(secret, gameId + "." + versionId + "." + expiry + "." + scopeLabel)).slice(0, 16);
  const actual = Uint8Array.from(signature.match(/.{2}/g) || [], (byte) => Number.parseInt(byte, 16));
  if (actual.length !== expected.length) throw new Error("invalid_preview_signature");
  let mismatch = 0;
  for (let index = 0; index < expected.length; index += 1) mismatch |= expected[index] ^ actual[index];
  if (mismatch !== 0) throw new Error("invalid_preview_signature");
  return { gameId, versionId, expiresAt, scope: scopeLabel === "r" ? "reviewer" : scopeLabel === "a" ? "arena" : scopeLabel === "l" ? "player" : "developer" };
}

export function safeObjectPath(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { throw new Error("invalid_asset_path"); }
  if (decoded.includes("\\\\") || /[\\u0000-\\u001f\\u007f]/.test(decoded)) throw new Error("invalid_asset_path");
  const trimmed = decoded.replace(/^\\/+/, "");
  const value = trimmed || "index.html";
  const segments = value.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) throw new Error("invalid_asset_path");
  return segments.join("/");
}

export function buildPreviewCsp(parentOrigins) {
  const origins = String(parentOrigins || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (origins.length === 0) throw new Error("preview_parent_origins_required");
  for (const origin of origins) {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" || parsed.origin !== origin) throw new Error("invalid_preview_parent_origin");
  }
  return [
    "sandbox allow-scripts allow-same-origin allow-pointer-lock",
    "default-src 'self' data: blob:",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors " + origins.join(" ")
  ].join("; ");
}
