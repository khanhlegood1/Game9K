import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPreviewCsp,
  createPreviewHost,
  safeObjectPath,
  assertIsolatedPreviewDomain,
  verifyPreviewHost
} from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const baseDomain = "preview.game9k.net";
const appBaseDomain = "game9k.com";

test("creates and verifies a short-lived signed isolated hostname", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const url = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret }));
  const token = await verifyPreviewHost(url.hostname, { baseDomain, appBaseDomain, secret });
  assert.equal(token.gameId, gameId);
  assert.equal(token.versionId, versionId);
  assert.equal(token.expiresAt, expiresAt);
});

test("reviewer and developer preview capabilities have distinct signed scopes", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const developer = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret }));
  const reviewer = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope: "reviewer" }));
  assert.equal((await verifyPreviewHost(developer.hostname, { baseDomain, appBaseDomain, secret })).scope, "developer");
  assert.equal((await verifyPreviewHost(reviewer.hostname, { baseDomain, appBaseDomain, secret })).scope, "reviewer");
  const arena = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope: "arena" }));
  const player = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope: "player" }));
  assert.equal((await verifyPreviewHost(arena.hostname, { baseDomain, appBaseDomain, secret })).scope, "arena");
  assert.equal((await verifyPreviewHost(player.hostname, { baseDomain, appBaseDomain, secret })).scope, "player");
  assert.notEqual(developer.hostname, reviewer.hostname);
  assert.notEqual(reviewer.hostname, arena.hostname);
  assert.notEqual(arena.hostname, player.hostname);
});

test("allows published-player capabilities up to 30 minutes but keeps other scopes at 10 minutes", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 20 * 60;
  const player = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope: "player" }));
  assert.equal((await verifyPreviewHost(player.hostname, { baseDomain, appBaseDomain, secret })).scope, "player");
  const developer = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret }));
  await assert.rejects(() => verifyPreviewHost(developer.hostname, { baseDomain, appBaseDomain, secret }));
});

test("rejects tampered, expired and wrong-domain preview hosts", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const url = new URL(await createPreviewHost({ gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret }));
  const labels = url.hostname.split(".");
  labels[4] = "s00000000000000000000000000000000";
  await assert.rejects(() => verifyPreviewHost(labels.join("."), { baseDomain, appBaseDomain, secret }));
  await assert.rejects(() => verifyPreviewHost(url.hostname, { baseDomain: "other.example", appBaseDomain, secret }));
  const expired = new URL(await createPreviewHost({ gameId, versionId, expiresAt: 1000000000, baseDomain, appBaseDomain, secret }));
  await assert.rejects(() => verifyPreviewHost(expired.hostname, { baseDomain, appBaseDomain, secret }));
});

test("normalizes asset path and rejects traversal and malformed encoding", () => {
  assert.equal(safeObjectPath("/"), "index.html");
  assert.equal(safeObjectPath("/assets/app.js"), "assets/app.js");
  assert.throws(() => safeObjectPath("/%2e%2e/secrets.txt"));
  assert.throws(() => safeObjectPath("/assets/%2F%2e%2e/secret"));
  assert.throws(() => safeObjectPath("/assets/%ZZ"));
});

test("CSP only allows configured HTTPS parent origins", () => {
  const csp = buildPreviewCsp("https://game9k.com,https://www.game9k.com");
  assert.match(csp, /(?:^|; )sandbox allow-scripts(?:;|$)/);\n  assert.doesNotMatch(csp, /allow-same-origin|allow-pointer-lock|allow-top-navigation|allow-popups|allow-downloads|allow-forms/);
  assert.match(csp, /frame-ancestors https:\/\/game9k.com https:\/\/www.game9k.com/);
  assert.throws(() => buildPreviewCsp("https://game9k.com,https://evil.example/path"));
  assert.throws(() => buildPreviewCsp(""));
});

test("requires preview and application to use separate registrable domains", () => {
  assert.deepEqual(assertIsolatedPreviewDomain("game9k.com", "preview.game9k.net"), {
    appBaseDomain: "game9k.com",
    previewBaseDomain: "preview.game9k.net"
  });
  for (const preview of ["game9k.com", "preview.game9k.com"]) {
    assert.throws(() => assertIsolatedPreviewDomain("game9k.com", preview));
  }
  assert.throws(() => assertIsolatedPreviewDomain("www.game9k.com", "game9k.com"));
  assert.throws(() => assertIsolatedPreviewDomain("game9k.com", "localhost"));
  assert.throws(() => assertIsolatedPreviewDomain("", "preview.game9k.net"));
});
