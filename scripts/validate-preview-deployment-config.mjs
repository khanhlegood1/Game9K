import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const compose = readFileSync(new URL("../docker-compose.yml", import.meta.url), "utf8");
const envExample = readFileSync(new URL("../apps/web/.env.example", import.meta.url), "utf8");
const wrangler = readFileSync(new URL("../runtime/preview-worker/wrangler.toml", import.meta.url), "utf8");

const webService = compose.match(/^  web:\n([\s\S]*?)(?=^  [a-z0-9_-]+:|^volumes:)/m)?.[1];
assert.ok(webService, "docker-compose.yml must define the web service");
assert.match(webService, /^      PREVIEW_WORKER_BASE_URL: \$\{PREVIEW_WORKER_BASE_URL:-\}$/m);
assert.match(webService, /^      PREVIEW_SIGNING_SECRET: \$\{PREVIEW_SIGNING_SECRET:-\}$/m);
assert.doesNotMatch(webService, /APP_BASE_DOMAIN|PREVIEW_BASE_DOMAIN/);

assert.match(envExample, /^PREVIEW_WORKER_BASE_URL=$/m);
assert.match(envExample, /^PREVIEW_SIGNING_SECRET=$/m);
assert.doesNotMatch(envExample, /^APP_BASE_DOMAIN=|^PREVIEW_BASE_DOMAIN=/m);

const originsMatch = wrangler.match(/^PREVIEW_PARENT_ORIGINS = "([^"]+)"$/m);
assert.ok(originsMatch, "Wrangler must configure explicit preview parent origins");
const parentOrigins = originsMatch[1].split(",");
for (const origin of parentOrigins) {
  const parsed = new URL(origin);
  assert.equal(parsed.protocol, "https:", "preview parent origins must use HTTPS");
  assert.equal(parsed.origin, origin, "preview parent origins must be exact origins without paths");
}
for (const expected of [
  "https://game9k-web-khanhlegood1.vercel.app",
  "https://game9k-web-iota.vercel.app",
  "https://game9k-web-git-main-khanhlegood1.vercel.app"
]) {
  assert.ok(parentOrigins.includes(expected), "missing configured Game9K Vercel parent origin: " + expected);
}

console.log("Preview deployment config matches the current Game9K Vercel origins and workers.dev path-token issuer.");
