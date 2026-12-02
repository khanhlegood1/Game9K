import test from "node:test";
import assert from "node:assert/strict";
import handler from "../src/index.mjs";
import { createPreviewHost } from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const appBaseDomain = "game9k.com";
const previewBaseDomain = "preview.game9k-preview.net";

function makeObject(body = "game asset") {
  const bytes = new TextEncoder().encode(body);
  return {
    size: bytes.byteLength,
    httpEtag: '"immutable-etag"',
    body: new Response(bytes).body,
    writeHttpMetadata(headers) {
      headers.set("Content-Type", "application/octet-stream");
    }
  };
}

function makeEnv({ versionStatus = "preview_ready", gamePublished = true, storageObject = makeObject() } = {}) {
  const calls = { versionLookups: 0, gameLookups: 0, gets: 0, heads: 0, lastKey: null };
  const env = {
    INSPECTED_BUILDS: {
      async get(key) {
        calls.gets += 1;
        calls.lastKey = key;
        return storageObject;
      },
      async head(key) {
        calls.heads += 1;
        calls.lastKey = key;
        return storageObject ? {\n          size: storageObject.size,\n          httpEtag: storageObject.httpEtag,\n          writeHttpMetadata(headers) {\n            headers.set("Content-Type", "application/octet-stream");\n          }\n        } : null;
      }
    },
    PREVIEW_SIGNING_SECRET: secret,
    PREVIEW_BASE_DOMAIN: previewBaseDomain,
    APP_BASE_DOMAIN: appBaseDomain,
    PREVIEW_PARENT_ORIGINS: "https://game9k.com,https://www.game9k.com",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-only-service-role-key"
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/game_versions")) {
      calls.versionLookups += 1;
      return Response.json([{
        status: versionStatus,
        inspected_object_key: `games/${gameId}/versions/${versionId}/`
      }]);
    }
    if (url.pathname.endsWith("/games")) {
      calls.gameLookups += 1;
      return Response.json(gamePublished ? [{ id: gameId }] : []);
    }
    return new Response("unexpected upstream request", { status: 404 });
  };
  return { env, calls, restore: () => { globalThis.fetch = originalFetch; } };
}

async function previewRequest(t, { scope = "developer", path = "/index.html", method = "GET" } = {}) {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const previewUrl = await createPreviewHost({
    gameId,
    versionId,
    expiresAt,
    baseDomain: previewBaseDomain,
    appBaseDomain,
    secret,
    scope
  });
  const url = new URL(previewUrl);
  url.pathname = path;
  return new Request(url, { method });
}

test("fails closed when required runtime configuration is missing", async () => {
  const response = await handler.fetch(new Request("https://invalid.example/index.html"), {
    APP_BASE_DOMAIN: appBaseDomain
  });
  assert.equal(response.status, 503);
});

test("rejects methods other than GET and HEAD before touching dependencies", async () => {
  const { env, calls, restore } = makeEnv();
  try {
    const request = await previewRequest(null, { method: "POST" });
    const response = await handler.fetch(request, env);
    assert.equal(response.status, 405);
    assert.equal(calls.versionLookups, 0);
    assert.equal(calls.gets, 0);
  } finally {
    restore();
  }
});

test("rejects invalid preview hostnames without querying Supabase or storage", async () => {
  const { env, calls, restore } = makeEnv();
  try {
    const response = await handler.fetch(new Request("https://not-a-capability.preview.game9k-preview.net/index.html"), env);
    assert.equal(response.status, 403);
    assert.equal(calls.versionLookups, 0);
    assert.equal(calls.gets, 0);
  } finally {
    restore();
  }
});

test("serves an authorized developer asset with restrictive security headers", async () => {
  const { env, calls, restore } = makeEnv();
  try {
    const request = await previewRequest(null, { path: "/assets/main.js" });
    const response = await handler.fetch(request, env);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "game asset");
    assert.equal(calls.versionLookups, 1);
    assert.equal(calls.gets, 1);
    assert.equal(calls.lastKey, `games/${gameId}/versions/${versionId}/assets/main.js`);
    assert.match(response.headers.get("Content-Security-Policy"), /sandbox allow-scripts/);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(response.headers.get("Cache-Control"), "private, no-store, max-age=0");
    assert.equal(response.headers.get("Permissions-Policy"), "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  } finally {
    restore();
  }
});

test("HEAD reads object metadata without opening an asset body", async () => {
  const { env, calls, restore } = makeEnv();
  try {
    const request = await previewRequest(null, { method: "HEAD" });
    const response = await handler.fetch(request, env);
    assert.equal(response.status, 200);
    assert.equal(response.body, null);
    assert.equal(response.headers.get("Content-Length"), String(new TextEncoder().encode("game asset").byteLength));
    assert.equal(calls.heads, 1);
    assert.equal(calls.gets, 0);
  } finally {
    restore();
  }
});

test("does not serve developer previews after the version leaves preview_ready", async () => {
  const { env, calls, restore } = makeEnv({ versionStatus: "published" });
  try {
    const request = await previewRequest(null);
    const response = await handler.fetch(request, env);
    assert.equal(response.status, 404);
    assert.equal(calls.versionLookups, 1);
    assert.equal(calls.gets, 0);
  } finally {
    restore();
  }
});

test("player capability requires the version to remain the game's published version", async () => {
  const { env, calls, restore } = makeEnv({ versionStatus: "published", gamePublished: false });
  try {
    const request = await previewRequest(null, { scope: "player" });
    const response = await handler.fetch(request, env);
    assert.equal(response.status, 404);
    assert.equal(calls.versionLookups, 1);
    assert.equal(calls.gameLookups, 1);
    assert.equal(calls.gets, 0);
  } finally {
    restore();
  }
});

test("returns 503 when Supabase authorization lookup fails", async () => {
  const { env, calls, restore } = makeEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("upstream unavailable", { status: 503 });
  try {
    const request = await previewRequest(null);
    const response = await handler.fetch(request, env);
    assert.equal(response.status, 503);
    assert.equal(calls.gets, 0);
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});
