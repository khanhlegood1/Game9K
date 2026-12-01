import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import { createPreviewHost } from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const baseDomain = "preview.game9k.net";
const appBaseDomain = "game9k.com";
const prefix = "games/" + gameId + "/versions/" + versionId + "/";

async function runScopedRequest(t, {
  scope,
  versionStatus,
  battleOpen = false,
  battleLookupFails = false,
  gameLookupFails = false,
  gamePublished = true
}) {
  const expiresAt = Math.floor(Date.now() / 1000) + (scope === "arena" ? 600 : scope === "player" ? 1800 : 300);
  const url = new URL(await createPreviewHost({
    gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope
  }));
  url.pathname = "/index.html";

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") {
      return Response.json([{
        status: versionStatus,
        inspected_object_key: prefix
      }]);
    }
    if (target.pathname === "/rest/v1/games") {
      assert.equal(target.searchParams.get("status"), "eq.published");
      assert.equal(target.searchParams.get("published_version_id"), "eq." + versionId);
      if (gameLookupFails) throw new Error("simulated Supabase outage");
      return Response.json(gamePublished ? [{ id: gameId }] : []);
    }
    if (target.pathname === "/rest/v1/playtest_battles") {
      assert.equal(target.searchParams.get("status"), "eq.open");
      assert.equal(target.searchParams.get("game_id"), "eq." + gameId);
      assert.match(target.searchParams.get("or") || "", new RegExp(versionId));
      if (battleLookupFails) throw new Error("simulated Supabase outage");
      return Response.json(battleOpen ? [{ id: "battle-1" }] : []);
    }
    throw new Error("unexpected database request " + target.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  return worker.fetch(new Request(url), {
    PREVIEW_BASE_DOMAIN: baseDomain,
    APP_BASE_DOMAIN: appBaseDomain,
    PREVIEW_SIGNING_SECRET: secret,
    PREVIEW_PARENT_ORIGINS: "https://game9k.com",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
    INSPECTED_BUILDS: {
      async get(key) {
        assert.equal(key, prefix + "index.html");
        return {
          body: new Blob(["<!doctype html><title>scope test</title>"]).stream(),
          size: 42,
          httpEtag: '"scope-etag"',
          writeHttpMetadata(headers) { headers.set("Content-Type", "text/html"); }
        };
      }
    }
  });
}

test("developer capability serves only a preview_ready version", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "developer",
    versionStatus: "preview_ready"
  });
  assert.equal(response.status, 200);
});

test("reviewer capability serves an in_review version", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "reviewer",
    versionStatus: "in_review"
  });
  assert.equal(response.status, 200);
});

test("reviewer capability cannot serve a preview_ready version", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "reviewer",
    versionStatus: "preview_ready"
  });
  assert.equal(response.status, 404);
});

test("arena capability requires a currently open battle containing the version", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "arena",
    versionStatus: "approved",
    battleOpen: true
  });
  assert.equal(response.status, 200);
});

test("arena capability is revoked when no open battle contains the version", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "arena",
    versionStatus: "approved",
    battleOpen: false
  });
  assert.equal(response.status, 404);
});

test("arena capability fails closed when the battle authorization lookup is unavailable", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "arena",
    versionStatus: "approved",
    battleLookupFails: true
  });
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "Preview authorization is temporarily unavailable");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("player capability serves only the exact currently published version", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "player",
    versionStatus: "published",
    gamePublished: true
  });
  assert.equal(response.status, 200);
});

test("player capability is revoked when the game no longer points to the version", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "player",
    versionStatus: "published",
    gamePublished: false
  });
  assert.equal(response.status, 404);
});

test("player capability fails closed when the published-game lookup is unavailable", async (t) => {
  const response = await runScopedRequest(t, {
    scope: "player",
    versionStatus: "published",
    gameLookupFails: true
  });
  assert.equal(response.status, 503);
  assert.equal(await response.text(), "Preview authorization is temporarily unavailable");
  assert.equal(response.headers.get("cache-control"), "no-store");
});
