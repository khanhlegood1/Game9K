import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../src/routes/api");
const playerId = "11111111-1111-4111-8111-111111111111";
const pathId = "22222222-2222-4222-8222-222222222222";
const enrollmentId = "33333333-3333-4333-8333-333333333333";

function loadHandler(relativePath, deps) {
  let source = readFileSync(resolve(apiRoot, relativePath), "utf8");
  source = source.replace(/^import type .*?;\s*/gm, "");
  source = source.replace(
    /import\s+\{([\s\S]*?)\}\s+from\s+["'][^"']+["'];/,
    (_match, names) => `const {${names}} = globalThis.__deps;`
  );
  source = source.replace("export default async function handler", "async function handler");
  source += "\nglobalThis.__handler = handler;\n";
  const compiled = stripTypeScriptTypes(source, { mode: "strip" });
  const context = { __deps: deps, console: { error() {} }, Date };
  vm.runInNewContext(compiled, context, { filename: relativePath });
  return context.__handler;
}

function response() {
  return {
    headers: {}, statusCode: null, payload: undefined, ended: false,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
    end() { this.ended = true; return this; }
  };
}

function request({ method = "POST", origin = "https://game9k.test", query = {}, headers = {} } = {}) {
  return { method, query, headers: { origin, ...headers } };
}

function enrollmentSetup({ user = { id: playerId }, rpcData = enrollmentId, rpcError = null } = {}) {
  const calls = { currentUser: 0, admin: 0, rpc: [] };
  const db = {
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      return { data: rpcData, error: rpcError };
    }
  };
  return {
    calls,
    deps: {
      prepareCors(req, res) {
        if (req.method === "OPTIONS") { res.status(204).end(); return true; }
        return false;
      },
      validWebOrigin(req) { return req.headers.origin === "https://game9k.test"; },
      param(req, name) { const value = req.query[name]; return typeof value === "string" ? value : null; },
      uuid(value) { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); },
      reply(res, status, payload) { res.setHeader("Cache-Control", "no-store"); return res.status(status).json(payload); },
      currentUser: async () => { calls.currentUser++; return user; },
      admin() { calls.admin++; return db; }
    }
  };
}

function loyaltySetup({ user = { id: playerId, email: "player@example.test" }, xp = 245, xpError = null } = {}) {
  const calls = { currentUser: 0, admin: 0, rpc: [], queries: [] };
  const rows = {
    profiles: { data: { display_name: "Test Player" } },
    daily_activity: { data: [{ activity_date: "2026-12-02", sessions_completed: 2, active_seconds: 90, xp_earned: 20 }] },
    daily_quest_progress: { data: [{ quest_id: "quest-1", progress: 1, reward_xp: 10 }] },
    user_badges: { data: [{ awarded_at: "2026-12-01T00:00:00Z" }] }
  };
  function query(table) {
    const entry = { table, filters: [], operations: [] };
    calls.queries.push(entry);
    const result = rows[table] || { data: [] };
    const chain = {
      select(columns) { entry.operations.push(["select", columns]); return chain; },
      eq(column, value) { entry.filters.push([column, value]); return chain; },
      order(column, options) { entry.operations.push(["order", column, options]); return chain; },
      limit(value) { entry.operations.push(["limit", value]); return chain; },
      maybeSingle() { return Promise.resolve(result); },
      then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); }
    };
    return chain;
  }
  const db = {
    from: query,
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      return { data: xp, error: xpError };
    }
  };
  return {
    calls,
    deps: {
      prepareCors(req, res) {
        if (req.method === "OPTIONS") { res.status(204).end(); return true; }
        return false;
      },
      currentUser: async () => { calls.currentUser++; return user; },
      reply(res, status, payload) { res.setHeader("Cache-Control", "no-store"); return res.status(status).json(payload); },
      admin() { calls.admin++; return db; }
    }
  };
}

test("learning path enrollment rejects method, origin, and malformed path ID before authentication", async () => {
  for (const [req, expected] of [
    [request({ method: "GET", query: { pathId } }), 405],
    [request({ origin: "https://attacker.test", query: { pathId } }), 403],
    [request({ query: { pathId: "bad-id" } }), 400]
  ]) {
    const state = enrollmentSetup();
    const handler = loadHandler("learning-paths/[pathId]/enroll.ts", state.deps);
    const res = response();
    await handler(req, res);
    assert.equal(res.statusCode, expected);
    assert.equal(state.calls.currentUser, 0);
    assert.equal(state.calls.admin, 0);
  }
});

test("learning path enrollment requires authentication before service-role access", async () => {
  const state = enrollmentSetup({ user: null });
  const handler = loadHandler("learning-paths/[pathId]/enroll.ts", state.deps);
  const res = response();
  await handler(request({ query: { pathId } }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(state.calls.admin, 0);
  assert.equal(state.calls.rpc.length, 0);
});

test("learning path enrollment binds the authenticated player and requested path to the RPC", async () => {
  const state = enrollmentSetup();
  const handler = loadHandler("learning-paths/[pathId]/enroll.ts", state.deps);
  const res = response();
  await handler(request({ query: { pathId } }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls.rpc[0])), {
    name: "enroll_learning_path",
    args: { p_player_id: playerId, p_path_id: pathId }
  });
  assert.equal(res.payload.enrollmentId, enrollmentId);
});

test("learning path enrollment maps unavailable paths to a safe conflict response", async () => {
  const state = enrollmentSetup({ rpcData: null, rpcError: { message: "internal database detail" } });
  const handler = loadHandler("learning-paths/[pathId]/enroll.ts", state.deps);
  const res = response();
  await handler(request({ query: { pathId } }), res);
  assert.equal(res.statusCode, 409);
  assert.doesNotMatch(JSON.stringify(res.payload), /internal database detail/);
});

test("loyalty summary rejects unsupported methods and unauthenticated callers before admin access", async () => {
  const methodState = loyaltySetup();
  const methodHandler = loadHandler("loyalty/me.ts", methodState.deps);
  const methodRes = response();
  await methodHandler(request({ method: "POST" }), methodRes);
  assert.equal(methodRes.statusCode, 405);
  assert.equal(methodState.calls.admin, 0);

  const authState = loyaltySetup({ user: null });
  const authHandler = loadHandler("loyalty/me.ts", authState.deps);
  const authRes = response();
  await authHandler(request({ method: "GET" }), authRes);
  assert.equal(authRes.statusCode, 401);
  assert.equal(authState.calls.admin, 0);
});

test("loyalty summary scopes every profile and progress query to the authenticated player", async () => {
  const state = loyaltySetup();
  const handler = loadHandler("loyalty/me.ts", state.deps);
  const res = response();
  await handler(request({ method: "GET" }), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls.rpc[0])), {
    name: "get_player_loyalty_xp",
    args: { p_player_id: playerId }
  });
  assert.equal(state.calls.queries.length, 4);
  for (const entry of state.calls.queries) {
    const identityColumn = entry.table === "profiles" ? "id" : "player_id";
    assert.ok(entry.filters.some(([column, value]) => column === identityColumn && value === playerId), `${entry.table} query must be player-scoped`);
  }
  assert.equal(res.payload.displayName, "Test Player");
  assert.equal(res.payload.xp, 245);
  assert.equal(res.payload.level, 3);
  assert.equal(res.payload.xpIntoLevel, 45);
  assert.equal(res.payload.xpToNextLevel, 55);
  assert.equal(res.payload.activity.length, 1);
  assert.equal(res.payload.quests.length, 1);
  assert.equal(res.payload.badges.length, 1);
});

test("loyalty summary fails closed when XP aggregation errors or returns an invalid total", async () => {
  for (const options of [
    { xp: null, xpError: { message: "private database error" } },
    { xp: -1 },
    { xp: 1.5 },
    { xp: Number.MAX_SAFE_INTEGER + 1 }
  ]) {
    const state = loyaltySetup(options);
    const handler = loadHandler("loyalty/me.ts", state.deps);
    const res = response();
    await handler(request({ method: "GET" }), res);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(JSON.parse(JSON.stringify(res.payload)), { error: "Loyalty summary is temporarily unavailable." });
  }
});
