import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const compose = readFileSync(new URL("../docker-compose.yml", import.meta.url), "utf8");
const envExample = readFileSync(new URL("../apps/web/.env.example", import.meta.url), "utf8");

const webService = compose.match(/^  web:\n([\s\S]*?)(?=^  [a-z0-9_-]+:|^volumes:)/m)?.[1];
assert.ok(webService, "docker-compose.yml must define the web service");
assert.match(webService, /^      PREVIEW_WORKER_BASE_URL: \$\{PREVIEW_WORKER_BASE_URL:-\}$/m);
assert.match(webService, /^      PREVIEW_SIGNING_SECRET: \$\{PREVIEW_SIGNING_SECRET:-\}$/m);
assert.doesNotMatch(webService, /APP_BASE_DOMAIN|PREVIEW_BASE_DOMAIN/);

assert.match(envExample, /^PREVIEW_WORKER_BASE_URL=$/m);
assert.match(envExample, /^PREVIEW_SIGNING_SECRET=$/m);
assert.doesNotMatch(envExample, /^APP_BASE_DOMAIN=|^PREVIEW_BASE_DOMAIN=/m);

console.log("Preview deployment configuration is aligned with the workers.dev path-token issuer.");
