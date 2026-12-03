import { createHmac } from "node:crypto";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function previewWorkerBaseUrl() {
  const configured = process.env.PREVIEW_WORKER_BASE_URL;
  if (!configured) throw new Error("Preview Worker URL is not configured.");
  let url: URL;
  try { url = new URL(configured); } catch { throw new Error("PREVIEW_WORKER_BASE_URL must be a valid HTTPS URL."); }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".workers.dev") ||
      url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new Error("PREVIEW_WORKER_BASE_URL must be the canonical HTTPS workers.dev origin.");
  }
  return url.origin;
}

export function createPreviewUrl(gameId: string, versionId: string, expiresAt: number, scope: "developer" | "reviewer" | "arena" | "player" = "developer") {
  if (!UUID_PATTERN.test(gameId) || !UUID_PATTERN.test(versionId)) throw new Error("Invalid preview identifiers.");
  const secret = process.env.PREVIEW_SIGNING_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("Preview signing secret is not configured.");
  if (!Number.isSafeInteger(expiresAt) || expiresAt < 1_000_000_000 || expiresAt > 9_999_999_999) throw new Error("Invalid preview expiry.");
  const scopeLabel = scope === "reviewer" ? "r" : scope === "arena" ? "a" : scope === "player" ? "l" : "p";
  const game = gameId.toLowerCase();
  const version = versionId.toLowerCase();
  const message = game + "." + version + "." + String(expiresAt) + "." + scopeLabel;
  const signature = createHmac("sha256", secret).update(message).digest().subarray(0, 16).toString("hex");
  const token = "g" + game.replace(/-/g, "") + ".v" + version.replace(/-/g, "") + ".e" + expiresAt + "." + scopeLabel + ".s" + signature;
  return previewWorkerBaseUrl() + "/p/" + token + "/index.html";
}

export function createPlayerPreviewUrl(gameId: string, versionId: string) {
  return createPreviewUrl(gameId, versionId, Math.floor(Date.now() / 1000) + 1800, "player");
}
