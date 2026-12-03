import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { verifyPreviewToken } from "../../../runtime/preview-worker/src/security.mjs";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../src/routes/api");
const source = readFileSync(resolve(apiRoot, "_lib/arena-preview.ts"), "utf8");

function loadIssuer(env) {
  const transformed = source
    .replace('import { createHmac } from "node:crypto";', "const { createHmac } = globalThis.__deps;")
    .replaceAll("export function ", "function ");
  const compiled = stripTypeScriptTypes(
    transformed + "\nglobalThis.__exports = { assertArenaPreviewConfiguration, createArenaPreviewUrl };\n",
    { mode: "strip" }
  );
  const context = {
    __deps: { createHmac },
    Buffer,
    URL,
    process: { env }
  };
  vm.runInNewContext(compiled, context, { filename: "arena-preview.ts" });
  return context.__exports;
}

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const workerOrigin = "https://game9k-isolated-preview.example-account.workers.dev";

test("Arena issuer creates a single workers.dev path token accepted by the preview Worker", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const issuer = loadIssuer({
    PREVIEW_SIGNING_SECRET: secret,
    PREVIEW_WORKER_BASE_URL: workerOrigin
  });
  const url = new URL(issuer.createArenaPreviewUrl(gameId, versionId, expiresAt));
  assert.equal(url.origin, workerOrigin);
  assert.equal(url.search, "");
  assert.equal(url.hash, "");
  const match = /^\/p\/([^/]+)\/index\.html$/.exec(url.pathname);
  assert.ok(match, "Arena URL must use the Worker's signed path-token route");
  const capability = await verifyPreviewToken(match[1], { secret });
  assert.equal(capability.gameId, gameId);
  assert.equal(capability.versionId, versionId);
  assert.equal(capability.expiresAt, expiresAt);
  assert.equal(capability.scope, "arena");
});

test("Arena issuer rejects non-workers.dev, custom-path and non-HTTPS Worker URLs", () => {
  for (const invalidUrl of [
    "https://preview.blooddonation.space",
    "https://game9k.example.com",
    "http://game9k.example-account.workers.dev",
    "https://game9k.example-account.workers.dev/custom"
  ]) {
    const issuer = loadIssuer({
      PREVIEW_SIGNING_SECRET: secret,
      PREVIEW_WORKER_BASE_URL: invalidUrl
    });
    assert.throws(() => issuer.assertArenaPreviewConfiguration(), /workers\.dev origin/);
  }
});

test("Arena issuer requires a strong secret and valid UUID/expiry inputs", () => {
  assert.throws(() => loadIssuer({
    PREVIEW_SIGNING_SECRET: "short",
    PREVIEW_WORKER_BASE_URL: workerOrigin
  }).assertArenaPreviewConfiguration(), /at least 32 bytes/);

  const issuer = loadIssuer({
    PREVIEW_SIGNING_SECRET: secret,
    PREVIEW_WORKER_BASE_URL: workerOrigin
  });
  assert.throws(() => issuer.createArenaPreviewUrl("bad", versionId, 1_800_000_000));
  assert.throws(() => issuer.createArenaPreviewUrl(gameId, versionId, 999));
  assert.throws(() => issuer.createArenaPreviewUrl(gameId, versionId, 10_000_000_000));
});
