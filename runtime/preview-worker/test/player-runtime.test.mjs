import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import { createPreviewHost } from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const baseDomain = "preview.game9k.com";

function makeEnv(publishedPointer) {
  return {
    PREVIEW_BASE_DOMAIN: baseDomain,
    PREVIEW_SIGNING_SECRET: secret,
    PREVIEW_PARENT_ORIGINS: "https://game9k.com",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
    INSPECTED_BUILDS: {
      async get(key) {
        assert.equal(key, "games/" + gameId + "/versions/" + versionId + "/index.html");
        return {
          body: new Blob(["<!doctype html><title>Published game</title>"]).stream(),
          httpEtag: '"test-etag"',
          writeHttpMetadata(headers) { headers.set("Content-Type", "text/html"); }
        };
      }
    },
    publishedPointer
  };
}

test("player runtime serves only the exact currently published game version", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const url = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, secret, scope: "player" }));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") return Response.json([{ status: "published", inspected_object_key: "games/" + gameId + "/versions/" + versionId + "/" }]);
    if (target.pathname === "/rest/v1/games") return Response.json([{ id: gameId }]);
    throw new Error("unexpected database request " + target.pathname);
  };
  try {
    const response = await worker.fetch(new Request(url), makeEnv(versionId));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-security-policy") || "", /frame-ancestors https:\/\/game9k.com/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("player runtime rejects a version that is no longer the live published pointer", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const url = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, secret, scope: "player" }));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") return Response.json([{ status: "published", inspected_object_key: "games/" + gameId + "/versions/" + versionId + "/" }]);
    if (target.pathname === "/rest/v1/games") return Response.json([]);
    throw new Error("unexpected database request " + target.pathname);
  };
  try {
    const response = await worker.fetch(new Request(url), makeEnv(null));
    assert.equal(response.status, 404);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
