import { createHmac } from "node:crypto";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createPreviewUrl(gameId: string, versionId: string, expiresAt: number, scope: "developer" | "reviewer" | "arena" | "player" = "developer") {
  if (!UUID_PATTERN.test(gameId) || !UUID_PATTERN.test(versionId)) {
    throw new Error("Invalid preview identifiers.");
  }
  const secret = process.env.PREVIEW_SIGNING_SECRET;
  const baseDomain = process.env.PREVIEW_BASE_DOMAIN;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("Preview signing secret is not configured.");
  if (!baseDomain || !/^[a-z0-9.-]+$/i.test(baseDomain) || baseDomain.startsWith(".") || baseDomain.endsWith(".")) {
    throw new Error("Preview base domain is not configured.");
  }
  const scopeLabel = scope === "reviewer" ? "r" : scope === "arena" ? "a" : scope === "player" ? "l" : "p";
  const message = gameId.toLowerCase() + "." + versionId.toLowerCase() + "." + String(expiresAt) + "." + scopeLabel;
  const signature = createHmac("sha256", secret).update(message).digest().subarray(0, 16).toString("hex");
  const gameHex = gameId.replace(/-/g, "").toLowerCase();
  const versionHex = versionId.replace(/-/g, "").toLowerCase();
  const hostname = "g" + gameHex + ".v" + versionHex + ".e" + expiresAt + "." + scopeLabel + ".s" + signature + "." + baseDomain.toLowerCase();
  return "https://" + hostname + "/index.html";
}

export function createPlayerPreviewUrl(gameId: string, versionId: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + 1800;
  return createPreviewUrl(gameId, versionId, expiresAt, "player");
}
