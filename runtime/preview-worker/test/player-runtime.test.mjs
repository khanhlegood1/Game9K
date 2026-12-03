import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import { createPreviewToken } from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const workerOrigin = "https://game9k-isolated-preview.example-account.workers.dev";

function makeEnv(publishedPointer) {
  return {
    PREVIEW_SIGNING_SECRET: secret,
    PREVIEW_PARENT_ORIGINS: "https://game9k.com",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
    INSPECTED_BUILDS: {
      async get(key) {
        assert.equal(key, "games/" + gameId + "/versions/" + versionId + "/index.html");
        return {
          body: new Blob(["<!doctype html><title>Published game</title>"]).stream(),
          size: 44,
          httpEtag: '"test-etag"',
          writeHttpMetadata(headers) { headers.set("Content-Type", "text/html"); }
        };
      },
      async head(key) {
        assert.equal(key, "games/" + gameId + "/versions/" + versionId + "/index.html");
        return {
          size: 44,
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
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "player" });
  const url = new URL("/p/" + token + "/index.html", workerOrigin);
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
    assert.equal(response.headers.get("content-length"), "44");
    assert.match(response.headers.get("content-security-policy") || "", /frame-ancestors https:\/\/game9k.com/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("player runtime rejects a version that is no longer the live published pointer", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "player" });
  const url = new URL("/p/" + token + "/index.html", workerOrigin);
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


test("preview runtime rejects non-read methods before touching storage", async () => {
  const response = await worker.fetch(new Request("https://game9k-isolated-preview.example-account.workers.dev/index.html", { method: "POST" }), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("preview runtime fails closed when required bindings are missing", async () => {
  const response = await worker.fetch(new Request("https://invalid.example/index.html"), {});
  assert.equal(response.status, 503);
});

test("published player HEAD response keeps security headers and omits the body", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "player" });
  const url = new URL("/p/" + token + "/index.html", workerOrigin);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") return Response.json([{ status: "published", inspected_object_key: "games/" + gameId + "/versions/" + versionId + "/" }]);
    if (target.pathname === "/rest/v1/games") return Response.json([{ id: gameId }]);
    throw new Error("unexpected database request " + target.pathname);
  };
  try {
    const response = await worker.fetch(new Request(url, { method: "HEAD" }), makeEnv(versionId));
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "");
    assert.equal(response.headers.get("content-length"), "44");
    assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    const csp = response.headers.get("content-security-policy") || "";
    assert.match(csp, /(?:^|; )sandbox allow-scripts(?:;|$)/);
    assert.doesNotMatch(csp, /allow-same-origin|allow-pointer-lock|allow-top-navigation|allow-popups|allow-downloads|allow-forms/);
    assert.equal(response.headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("preview runtime rejects a signed hostname for another preview domain", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "developer" });
  const url = new URL("/p/" + token + "/index.html", workerOrigin);
  url.pathname = "/p/not-a-capability/index.html";
  const response = await worker.fetch(new Request(url), makeEnv(null));
  assert.equal(response.status, 403);
});


test("preview runtime returns a controlled 503 when inspected storage is unavailable", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "player" });
  const url = new URL("/p/" + token + "/index.html", workerOrigin);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") return Response.json([{ status: "published", inspected_object_key: "games/" + gameId + "/versions/" + versionId + "/" }]);
    if (target.pathname === "/rest/v1/games") return Response.json([{ id: gameId }]);
    throw new Error("unexpected database request " + target.pathname);
  };
  const env = makeEnv(versionId);
  env.INSPECTED_BUILDS.get = async () => { throw new Error("simulated R2 outage"); };
  try {
    const response = await worker.fetch(new Request(url), env);
    assert.equal(response.status, 503);
    assert.equal(await response.text(), "Preview storage is temporarily unavailable");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("preview runtime returns 404 when an inspected asset does not exist", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "player" });
  const url = new URL("/p/" + token + "/index.html", workerOrigin);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") return Response.json([{ status: "published", inspected_object_key: "games/" + gameId + "/versions/" + versionId + "/" }]);
    if (target.pathname === "/rest/v1/games") return Response.json([{ id: gameId }]);
    throw new Error("unexpected database request " + target.pathname);
  };
  const env = makeEnv(versionId);
  env.INSPECTED_BUILDS.get = async () => null;
  try {
    const response = await worker.fetch(new Request(url), env);
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "Preview asset not found");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("preview runtime reports missing host configuration as unavailable", async () => {
  const env = makeEnv(null);
  delete env.PREVIEW_SIGNING_SECRET;
  const response = await worker.fetch(new Request("https://invalid.example/index.html"), env);
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "Preview runtime is not configured");
});

test("preview runtime reports invalid parent-origin configuration as unavailable", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "developer" });
  const url = new URL("/p/" + token + "/index.html", workerOrigin);
  const env = makeEnv(null);
  env.PREVIEW_PARENT_ORIGINS = "https://game9k.com/unexpected-path";
  const response = await worker.fetch(new Request(url), env);
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "Preview runtime is not configured");
});
