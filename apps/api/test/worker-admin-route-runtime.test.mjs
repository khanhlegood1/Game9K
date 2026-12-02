import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../api");

function loadHandler(relativePath, deps) {
  let source = readFileSync(resolve(apiRoot, relativePath), "utf8");
  source = source.replace(/^import type .*?;\s*/gm, "");
  source = source.replace(
    /import\s+\{([\s\S]*?)\}\s+from\s+["'][^"']+["'];/,
    (_match, names) => `const {${names}} = globalThis.__deps;`
  );
  const exportName = relativePath === "_lib/worker-admin.ts" ? "handleInspectionAction" : "handler";
  source = source.replace(
    exportName === "handleInspectionAction"
      ? "export async function handleInspectionAction"
      : "export default async function handler",
    exportName === "handleInspectionAction" ? "async function handleInspectionAction" : "async function handler"
  );
  source += `\nglobalThis.__moduleExports = { ${exportName === "handler" ? "default: handler" : "handleInspectionAction"} };\n`;
  const compiled = stripTypeScriptTypes(source, { mode: "strip" }).replace(/^\\s*export\\s*\\{\\s*\\};?\\s*$/gm, "");
  const context = { __deps: deps, console: { error() {} } };
  vm.runInNewContext(compiled, context, { filename: relativePath });
  return context.__moduleExports;
}

function response() {
  return {
    headers: {},
    statusCode: null,
    payload: undefined,
    ended: false,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
    end() { this.ended = true; return this; }
  };
}

function request({ method = "POST", origin = "https://game9k.test", query = {}, body = {}, headers = {} } = {}) {
  return { method, query, body, headers: { origin, ...headers } };
}

function database({ roles = [{ role: "admin" }], roleError = null, rpcError = null, rpcData = "audit-1", events = [] } = {}) {
  const calls = { rpc: [], tables: [] };
  const db = {
    from(table) {
      calls.tables.push(table);
      const result = table === "user_roles"
        ? { data: roles, error: roleError }
        : { data: events, error: null };
      const builder = {
        select() { return this; },
        order() { return this; },
        limit(value) { calls.limit = value; return this; },
        eq(column, value) { calls.filters = [...(calls.filters || []), [column, value]]; return this; },
        then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); }
      };
      return builder;
    },
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      return { data: rpcData, error: rpcError };
    }
  };
  return { db, calls };
}

function deps({ user = { id: "11111111-1111-4111-8111-111111111111" }, dbState = {} } = {}) {
  const state = database(dbState);
  const calls = { currentUser: 0, admin: 0, ...state.calls };
  return {
    calls,
    deps: {
      prepareCors(req, res) {
        if (req.method === "OPTIONS") { res.status(204).end(); return true; }
        return false;
      },
      validWebOrigin(req) { return req.headers.origin === "https://game9k.test"; },
      currentUser: async () => { calls.currentUser++; return user; },
      admin: () => { calls.admin++; return state.db; },
      param(req, name) { const value = req.query[name]; return typeof value === "string" ? value : null; },
      body(req) { return req.body; },
      uuid(value) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); },
      reply(res, status, payload) { return res.status(status).json(payload); }
    }
  };
}

const versionId = "22222222-2222-4222-8222-222222222222";

test("worker retry handler rejects bad origin and method before authentication or service access", async () => {
  for (const req of [request({ origin: "https://evil.test" }), request({ method: "GET" })]) {
    const setup = deps();
    const { handleInspectionAction } = loadHandler("_lib/worker-admin.ts", setup.deps);
    const res = response();
    await handleInspectionAction(req, res, "retry");
    assert.ok([403, 405].includes(res.statusCode));
    assert.equal(setup.calls.currentUser, 0);
    assert.equal(setup.calls.admin, 0);
  }
});

test("worker retry handler validates version and reason before authentication", async () => {
  const setup = deps();
  const { handleInspectionAction } = loadHandler("_lib/worker-admin.ts", setup.deps);
  const res = response();
  await handleInspectionAction(request({ query: { versionId: "bad" }, body: { reason: "valid reason" } }), res, "retry");
  assert.equal(res.statusCode, 400);
  assert.equal(setup.calls.currentUser, 0);
  assert.equal(setup.calls.admin, 0);
});

test("worker retry handler returns 401 without constructing the service client", async () => {
  const setup = deps({ user: null });
  const { handleInspectionAction } = loadHandler("_lib/worker-admin.ts", setup.deps);
  const res = response();
  await handleInspectionAction(request({ query: { versionId }, body: { reason: "manual retry requested" } }), res, "retry");
  assert.equal(res.statusCode, 401);
  assert.equal(setup.calls.admin, 0);
});

test("worker retry handler denies non-admin users without invoking the privileged RPC", async () => {
  const setup = deps({ dbState: { roles: [{ role: "player" }] } });
  const { handleInspectionAction } = loadHandler("_lib/worker-admin.ts", setup.deps);
  const res = response();
  await handleInspectionAction(request({ query: { versionId }, body: { reason: "manual retry requested" } }), res, "retry");
  assert.equal(res.statusCode, 403);
  assert.equal(setup.calls.rpc.length, 0);
});

test("worker retry handler fails closed when role lookup errors", async () => {
  const setup = deps({ dbState: { roleError: { message: "database unavailable" } } });
  const { handleInspectionAction } = loadHandler("_lib/worker-admin.ts", setup.deps);
  const res = response();
  await handleInspectionAction(request({ query: { versionId }, body: { reason: "manual retry requested" } }), res, "retry");
  assert.equal(res.statusCode, 500);
  assert.equal(setup.calls.rpc.length, 0);
});

test("worker retry handler calls the expected RPC with the authenticated actor and validated input", async () => {
  const setup = deps();
  const { handleInspectionAction } = loadHandler("_lib/worker-admin.ts", setup.deps);
  const res = response();
  await handleInspectionAction(request({ query: { versionId }, body: { reason: "  manual retry requested  " } }), res, "retry");
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(setup.calls.rpc[0])), {
    name: "admin_retry_quarantined_inspection",
    args: {
      p_actor_user_id: "11111111-1111-4111-8111-111111111111",
      p_version_id: versionId,
      p_reason: "manual retry requested"
    }
  });
  assert.equal(res.payload.success, true);
});

test("worker retry handler maps database authorization and eligibility errors to safe statuses", async () => {
  for (const [code, expected] of [["42501", 403], ["22023", 409]]) {
    const setup = deps({ dbState: { rpcError: { code, message: "internal database detail" } } });
    const { handleInspectionAction } = loadHandler("_lib/worker-admin.ts", setup.deps);
    const res = response();
    await handleInspectionAction(request({ query: { versionId }, body: { reason: "manual retry requested" } }), res, "retry");
    assert.equal(res.statusCode, expected);
    assert.doesNotMatch(JSON.stringify(res.payload), /internal database detail/);
  }
});

test("worker audit route denies non-admin users before querying audit events", async () => {
  const setup = deps({ dbState: { roles: [{ role: "player" }] } });
  const { default: handler } = loadHandler("admin/worker/audit.ts", setup.deps);
  const res = response();
  await handler(request({ method: "GET" }), res);
  assert.equal(res.statusCode, 403);
  assert.deepEqual(setup.calls.tables, ["user_roles"]);
});

test("worker audit route returns bounded, filtered events for an administrator", async () => {
  const events = [{ id: "event-1" }];
  const setup = deps({ dbState: { events } });
  const { default: handler } = loadHandler("admin/worker/audit.ts", setup.deps);
  const res = response();
  await handler(request({ method: "GET", query: { limit: "25", versionId } }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.payload.events, events);
  assert.equal(setup.calls.tables.includes("worker_admin_audit_events"), true);
  assert.deepEqual(JSON.parse(JSON.stringify(setup.calls.filters)), [
    ["user_id", "11111111-1111-4111-8111-111111111111"],
    ["game_version_id", versionId]
  ]);
});

test("worker audit route rejects non-GET methods before authentication", async () => {
  const setup = deps();
  const { default: handler } = loadHandler("admin/worker/audit.ts", setup.deps);
  const res = response();
  await handler(request({ method: "POST" }), res);
  assert.equal(res.statusCode, 405);
  assert.equal(setup.calls.currentUser, 0);
  assert.equal(setup.calls.admin, 0);
});
