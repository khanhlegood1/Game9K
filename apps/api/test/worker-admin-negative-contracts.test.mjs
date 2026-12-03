import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../src/routes/api");
const source = (path) => readFileSync(resolve(apiRoot, path), "utf8");
const position = (text, pattern, label) => {
  const index = text.search(pattern);
  assert.notEqual(index, -1, `missing contract: ${label}`);
  return index;
};

test("worker mutation endpoints reject invalid origin and method before authentication", () => {
  const text = source("_lib/worker-admin.ts");
  const origin = position(text, /!validWebOrigin\(req\)/, "origin rejection");
  const method = position(text, /req\.method !== "POST"/, "POST-only method guard");
  const identity = position(text, /currentUser\(req\)/, "authentication");
  const service = position(text, /const serviceDb = admin\(\)/, "service client");
  assert.ok(origin < method && method < identity && identity < service);
  assert.match(text, /reply\(res, 403/);
  assert.match(text, /reply\(res, 405/);
});

test("worker mutation endpoints validate version ID and reason before service access", () => {
  const text = source("_lib/worker-admin.ts");
  const versionValidation = position(text, /!versionId \|\| !uuid\(versionId\)/, "UUID validation");
  const reasonValidation = position(text, /reason\.length < 8 \|\| reason\.length > 500/, "reason length bounds");
  const service = position(text, /const serviceDb = admin\(\)/, "service client");
  assert.ok(versionValidation < service && reasonValidation < service);
  assert.match(text, /A reason is required/);
  assert.match(text, /Invalid version ID/);
});

test("worker mutation endpoints return 401 for missing identity and 403 for non-admin", () => {
  const text = source("_lib/worker-admin.ts");
  assert.match(text, /if \(!user\) return reply\(res, 401/);
  assert.match(text, /if \(!roles\?\.some\(\(item: \{ role: string \}\) => item\.role === "admin"\)\) \{\s*return reply\(res, 403/s);
});

test("worker mutation endpoints fail closed when role lookup fails and never call RPC", () => {
  const text = source("_lib/worker-admin.ts");
  const roleError = position(text, /if \(roleError\) return reply\(res, 500/, "role lookup failure");
  const adminCheck = position(text, /item\.role === "admin"/, "admin authorization");
  const rpc = position(text, /serviceDb\.rpc\(rpc/, "privileged RPC");
  assert.ok(roleError < adminCheck && adminCheck < rpc);
  assert.match(text, /Could not verify administrator access/);
});

test("worker mutation RPC errors map authorization and eligibility failures safely", () => {
  const text = source("_lib/worker-admin.ts");
  assert.match(text, /error\.code === "42501"[\s\S]*?reply\(res, 403/);
  assert.match(text, /error\.code === "22023"[\s\S]*?reply\(res, 409/);
  assert.match(text, /Worker inspection action failed/);
  assert.doesNotMatch(text, /return reply\(res, 500, \{ error: error\.message/);
});

test("audit endpoint authorizes admin before querying audit-event data", () => {
  const text = source("admin/worker/audit.ts");
  const identity = position(text, /currentUser\(req\)/, "identity");
  const roleLookup = position(text, /from\("user_roles"\)/, "role lookup");
  const adminCheck = position(text, /item\.role === "admin"/, "admin check");
  const auditQuery = position(text, /from\("worker_admin_audit_events"\)/, "audit data query");
  assert.ok(identity < roleLookup && roleLookup < adminCheck && adminCheck < auditQuery);
  assert.match(text, /if \(!user\) return reply\(res, 401/);
  assert.match(text, /return reply\(res, 403, \{ error: "Administrator access required\."/);
});

test("audit endpoint bounds result count and validates optional version filter", () => {
  const text = source("admin/worker/audit.ts");
  assert.match(text, /parsedLimit < 1 \|\| parsedLimit > 100/);
  assert.match(text, /Number\.isInteger\(parsedLimit\)/);
  assert.match(text, /versionId && !uuid\(versionId\)/);
  assert.match(text, /\.limit\(parsedLimit\)/);
});

test("audit endpoint is read-only and rejects non-GET methods", () => {
  const text = source("admin/worker/audit.ts");
  assert.match(text, /req\.method !== "GET"/);
  assert.match(text, /res\.setHeader\("Allow", "GET, OPTIONS"\)/);
  assert.doesNotMatch(text, /\.insert\(|\.update\(|\.delete\(|\.rpc\(/);
});
