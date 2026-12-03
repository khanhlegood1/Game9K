import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../src/routes/api");
const source = (path) => readFileSync(resolve(apiRoot, path), "utf8");

const protectedRoutes = [
  "arena/battles/index.ts",
  "arena/sessions/[sessionId]/phase.ts",
  "arena/sessions/[sessionId]/vote.ts",
  "play/sessions/index.ts",
  "play/sessions/[sessionId]/end.ts",
  "play/sessions/[sessionId]/heartbeat.ts",
  "learning-paths/[pathId]/enroll.ts",
  "admin/worker/audit.ts",
];

function indexOfOrFail(text, pattern, label) {
  const index = text.search(pattern);
  assert.notEqual(index, -1, `missing security guard: ${label}`);
  return index;
}

for (const route of protectedRoutes) {
  test(`${route} checks origin and identity before privileged operations`, () => {
    const text = source(route);
    const origin = indexOfOrFail(text, /validWebOrigin\(req\)/, "validWebOrigin");
    const identity = indexOfOrFail(text, /currentUser\(req\)/, "currentUser");
    const privileged = indexOfOrFail(text, /\badmin\(\)|\.rpc\(/, "service database or RPC");
    assert.ok(origin < identity, "origin must be checked before authentication");
    assert.ok(identity < privileged, "identity must be resolved before privileged operations");
  });
}

test("retry and requeue route wrappers delegate to the shared guarded handler", () => {
  for (const route of [
    "admin/worker/versions/[versionId]/retry.ts",
    "admin/worker/versions/[versionId]/requeue.ts"
  ]) {
    const text = source(route);
    assert.match(text, /handleInspectionAction\(req,\s*res,/);
  }
});

test("worker admin actions require an admin role before invoking privileged RPC", () => {
  const text = source("_lib/worker-admin.ts");
  const roleLookup = indexOfOrFail(text, /from\("user_roles"\)/, "role lookup");
  const adminCheck = indexOfOrFail(text, /item\.role === "admin"/, "admin role check");
  const rpc = indexOfOrFail(text, /serviceDb\.rpc\(rpc/, "admin RPC");
  assert.ok(roleLookup < adminCheck);
  assert.ok(adminCheck < rpc);
  assert.match(text, /p_actor_user_id:\s*user\.id/);
  assert.match(text, /p_version_id:\s*versionId/);
});

test("bearer authentication validates the token with Supabase Auth", () => {
  const text = source("_lib/core.ts");
  assert.match(text, /client\.auth\.getUser\(authorization\.slice\(7\)\)/);
  assert.doesNotMatch(text, /decode\s*\(.*authorization|atob\s*\(.*authorization/s);
});

test("caller-scoped database client forwards the caller Authorization header", () => {
  const text = source("_lib/core.ts");
  assert.match(text, /global:\s*\{\s*headers:\s*\{\s*Authorization:\s*authorization\s*\}\s*\}/s);
});
