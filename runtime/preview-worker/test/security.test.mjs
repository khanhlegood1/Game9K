import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPreviewCsp,
  createPreviewToken,
  safeObjectPath,
  verifyPreviewToken
} from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";

test("creates and verifies a short-lived signed path token", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const tokenValue = await createPreviewToken({ gameId, versionId, expiresAt, secret });
  assert.match(tokenValue, /^g[0-9a-f]{32}\.v[0-9a-f]{32}\.e[0-9]{10}\.p\.s[0-9a-f]{32}$/);
  const token = await verifyPreviewToken(tokenValue, { secret });
  assert.equal(token.gameId, gameId);
  assert.equal(token.versionId, versionId);
  assert.equal(token.expiresAt, expiresAt);
});

test("developer, reviewer, arena and player capabilities have distinct signed scopes", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const scopes = ["developer", "reviewer", "arena", "player"];
  const tokens = await Promise.all(scopes.map((scope) => createPreviewToken({ gameId, versionId, expiresAt, secret, scope })));
  for (let index = 0; index < scopes.length; index += 1) {
    assert.equal((await verifyPreviewToken(tokens[index], { secret })).scope, scopes[index]);
  }
  assert.equal(new Set(tokens).size, scopes.length);
});

test("allows published-player capabilities up to 30 minutes but keeps other scopes at 10 minutes", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 20 * 60;
  const player = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "player" });
  assert.equal((await verifyPreviewToken(player, { secret })).scope, "player");
  const developer = await createPreviewToken({ gameId, versionId, expiresAt, secret });
  await assert.rejects(() => verifyPreviewToken(developer, { secret }));
});

test("rejects tampered, expired and malformed path tokens", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret });
  const labels = token.split(".");
  labels[4] = "s00000000000000000000000000000000";
  await assert.rejects(() => verifyPreviewToken(labels.join("."), { secret }));
  const expired = await createPreviewToken({ gameId, versionId, expiresAt: 1000000000, secret });
  await assert.rejects(() => verifyPreviewToken(expired, { secret }));
  await assert.rejects(() => verifyPreviewToken(token + ".extra", { secret }));
  await assert.rejects(() => verifyPreviewToken("not-a-token", { secret }));
});

test("rejects cross-game, cross-version, expiry and scope substitution", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  const token = await createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "arena" });
  const labels = token.split(".");
  const otherGame = "223e4567-e89b-42d3-a456-426614174000".replace(/-/g, "");
  const otherVersion = "223e4567-e89b-42d3-a456-426614174001".replace(/-/g, "");

  for (const altered of [
    ["g" + otherGame, ...labels.slice(1)],
    [labels[0], "v" + otherVersion, ...labels.slice(2)],
    [labels[0], labels[1], "e" + String(expiresAt + 1), ...labels.slice(3)],
    [labels[0], labels[1], labels[2], "p", labels[4]]
  ]) {
    await assert.rejects(() => verifyPreviewToken(altered.join("."), { secret }));
  }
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
  assert.match(csp, /(?:^|; )sandbox allow-scripts(?:;|$)/);
  assert.doesNotMatch(csp, /allow-same-origin|allow-pointer-lock|allow-top-navigation|allow-popups|allow-downloads|allow-forms/);
  assert.match(csp, /frame-ancestors https:\/\/game9k.com https:\/\/www.game9k.com/);
  assert.throws(() => buildPreviewCsp("https://game9k.com,https://evil.example/path"));
  assert.throws(() => buildPreviewCsp(""));
});

test("rejects malformed identifiers and unsupported scopes", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 300;
  await assert.rejects(() => createPreviewToken({ gameId: "bad", versionId, expiresAt, secret }));
  await assert.rejects(() => createPreviewToken({ gameId, versionId, expiresAt, secret, scope: "admin" }));
});
