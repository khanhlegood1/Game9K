import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import { createPreviewHost } from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const baseDomain = "preview.game9k.net";
const appBaseDomain = "game9k.com";

function makeEnv() {
  const calls = { get: 0, head: 0 };
  const metadata = {
    size: 128,
    httpEtag: '"head-etag"',
    writeHttpMetadata(headers) {
      headers.set("Content-Type", "text/html");
    }
  };
  return {
    calls,
    env: {
      PREVIEW_BASE_DOMAIN: baseDomain,
    APP_BASE_DOMAIN: appBaseDomain,
      PREVIEW_SIGNING_SECRET: secret,
      PREVIEW_PARENT_ORIGINS: "https://game9k.com",
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
      INSPECTED_BUILDS: {
        async get() {
          calls.get += 1;
          throw new Error("GET must not be used for HEAD requests");
        },
        async head() {
          calls.head += 1;
          return metadata;
        }
      }
    }
  };
}

async function withPublishedGame(t, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") {
      return Response.json([{
        status: "published",
        inspected_object_key: "games/" + gameId + "/versions/" + versionId + "/"
      }]);
    }
    if (target.pathname === "/rest/v1/games") return Response.json([{ id: gameId }]);
    throw new Error("unexpected database request " + target.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const url = new URL(await createPreviewHost({
    gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope: "player"
  }));
  await callback(url);
}

test("HEAD requests use R2 head without opening an asset body stream", async (t) => {
  await withPublishedGame(t, async (url) => {
    const { env, calls } = makeEnv();
    const response = await worker.fetch(new Request(url, { method: "HEAD" }), env);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "");
    assert.deepEqual(calls, { get: 0, head: 1 });
    assert.equal(response.headers.get("etag"), '"head-etag"');
    assert.equal(response.headers.get("content-length"), "128");
    assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
    assert.equal(response.headers.get("cache-control"), "private, no-store, max-age=0");
    assert.match(response.headers.get("content-security-policy") || "", /sandbox allow-scripts/);
  });
});

test("HEAD requests return 404 when R2 reports a missing asset", async (t) => {
  await withPublishedGame(t, async (url) => {
    const { env, calls } = makeEnv();
    env.INSPECTED_BUILDS.head = async () => {
      calls.head += 1;
      return null;
    };
    const response = await worker.fetch(new Request(url, { method: "HEAD" }), env);
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "Preview asset not found");
    assert.deepEqual(calls, { get: 0, head: 1 });
  });
});

test("HEAD requests return a controlled 503 when R2 metadata lookup fails", async (t) => {
  await withPublishedGame(t, async (url) => {
    const { env, calls } = makeEnv();
    env.INSPECTED_BUILDS.head = async () => {
      calls.head += 1;
      throw new Error("simulated R2 outage");
    };
    const response = await worker.fetch(new Request(url, { method: "HEAD" }), env);
    assert.equal(response.status, 503);
    assert.equal(await response.text(), "Preview storage is temporarily unavailable");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(calls, { get: 0, head: 1 });
  });
});


test("HEAD requests fail closed when R2 returns an invalid object size", async (t) => {
  await withPublishedGame(t, async (url) => {
    const { env } = makeEnv();
    env.INSPECTED_BUILDS.head = async () => ({
      size: -1,
      httpEtag: '"invalid-size"',
      writeHttpMetadata(headers) { headers.set("Content-Type", "text/html"); }
    });
    const response = await worker.fetch(new Request(url, { method: "HEAD" }), env);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("content-length"), null);
    assert.equal(await response.text(), "Preview storage returned invalid object metadata");
  });
});
