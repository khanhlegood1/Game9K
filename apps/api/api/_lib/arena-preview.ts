import { createHmac } from "node:crypto";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeDomain(value: string, name: string) {
  const domain = value.trim().toLowerCase().replace(/\.$/, "");
  if (!domain || domain.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
    throw new Error(name + " must be a valid fully-qualified DNS domain.");
  }
  return domain;
}

export function assertArenaPreviewConfiguration() {
  const secret = process.env.PREVIEW_SIGNING_SECRET;
  const previewBaseDomain = process.env.PREVIEW_BASE_DOMAIN;
  const appBaseDomain = process.env.APP_BASE_DOMAIN;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("Preview signing secret must be at least 32 bytes.");
  if (!previewBaseDomain || !appBaseDomain) throw new Error("Application and preview base domains must be configured.");
  const app = normalizeDomain(appBaseDomain, "APP_BASE_DOMAIN");
  const preview = normalizeDomain(previewBaseDomain, "PREVIEW_BASE_DOMAIN");
  if (app === preview || app.endsWith("." + preview) || preview.endsWith("." + app)) {
    throw new Error("Preview domain must be on a separate registrable domain from the application.");
  }
  return { secret, previewBaseDomain: preview };
}

export function createArenaPreviewUrl(gameId: string, versionId: string, expiresAt: number) {
  if (!UUID_PATTERN.test(gameId) || !UUID_PATTERN.test(versionId) || !Number.isSafeInteger(expiresAt)) {
    throw new Error("Invalid preview capability parameters.");
  }
  const { secret, previewBaseDomain } = assertArenaPreviewConfiguration();
  const message = gameId.toLowerCase() + "." + versionId.toLowerCase() + "." + String(expiresAt) + ".a";
  const signature = createHmac("sha256", secret).update(message).digest().subarray(0, 16).toString("hex");
  const gameHex = gameId.replace(/-/g, "").toLowerCase();
  const versionHex = versionId.replace(/-/g, "").toLowerCase();
  const hostname = "g" + gameHex + ".v" + versionHex + ".e" + expiresAt + ".a.s" + signature + "." + previewBaseDomain;
  return "https://" + hostname + "/index.html";
}
