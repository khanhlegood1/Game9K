import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../src/routes/api");
const playerId = "11111111-1111-4111-8111-111111111111";
const gameId = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";

function loadHandler(relativePath, deps) {
  let source = readFileSync(resolve(apiRoot, relativePath), "utf8");
  source = source.replace(/^import type .*?;\s*/gm, "");
  source = source.replace(
    /import\s+\{([\s\S]*?)\}\s+from\s+["'][^"']+["'];/,
    (_match, names) => `const {${names}} = globalThis.__deps;`
  );
  source = source.replace("export default async function handler", "async function handler");
  source += "\nglobalThis.__handler = handler;\n";
  const compiled = stripTypeScriptTypes(source, { mode: "strip" }).replace(/^\\s*export\\s*\\{\\s*\\};?\\s*$/gm, "");
  const context = { __deps: deps, console: { error() {} } };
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

function request({ method = "POST", origin = "https://game9k.test", query = {}, body = {}, headers = {} } = {}) {
  return { method, query, body, headers: { origin, ...headers } };
}

function setup({ user = { id: playerId }, rpcData = "rpc-result", rpcError = null } = {}) {
  const calls = { currentUser: 0, admin: 0, rpc: [] };
  const db = {
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      return { data: rpcData, error: rpcError };
    }
  };
  const deps = {
    prepareCors(req, res) {
      if (req.method === "OPTIONS") { res.status(204).end(); return true; }
      return false;
    },
    validWebOrigin(req) { return req.headers.origin === "https://game9k.test"; },
    currentUser: async () => { calls.currentUser++; return user; },
    admin: () => { calls.admin++; return db; },
    param(req, name) { const value = req.query[name]; return typeof value === "string" ? value : null; },
    body(req) {
      if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return null; } }
      return req.body && typeof req.body === "object" ? req.body : null;
    },
    uuid(value) { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); },
    reply(res, status, payload) { res.setHeader("Cache-Control", "no-store"); return res.status(status).json(payload); }
  };
  return { calls, deps };
}

test("play session start rejects invalid method, origin, and game ID before authentication", async () => {
  for (const [req, expected] of [
    [request({ method: "GET" }), 405],
    [request({ origin: "https://evil.test", body: { gameId } }), 403],
    [request({ body: { gameId: "invalid" } }), 400]
  ]) {
    const state = setup();
    const handler = loadHandler("play/sessions/index.ts", state.deps);
    const res = response();
    await handler(req, res);
    assert.equal(res.statusCode, expected);
    assert.equal(state.calls.currentUser, 0);
    assert.equal(state.calls.admin, 0);
  }
});

test("play session start requires authentication before service-role access", async () => {
  const state = setup({ user: null });
  const handler = loadHandler("play/sessions/index.ts", state.deps);
  const res = response();
  await handler(request({ body: { gameId } }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(state.calls.admin, 0);
  assert.equal(state.calls.rpc.length, 0);
});

test("play session start binds the authenticated player to the requested game", async () => {
  const state = setup({ rpcData: [{ session_id: sessionId, version_id: gameId }] });
  const handler = loadHandler("play/sessions/index.ts", state.deps);
  const res = response();
  await handler(request({ body: { gameId } }), res);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls.rpc[0])), {
    name: "start_game_play_session",
    args: { p_player_id: playerId, p_game_id: gameId }
  });
  assert.equal(res.payload.sessionId, sessionId);
});

test("play heartbeat validates session and requires identity before calling the RPC", async () => {
  const state = setup({ user: null });
  const handler = loadHandler("play/sessions/[sessionId]/heartbeat.ts", state.deps);
  const res = response();
  await handler(request({ query: { sessionId } }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(state.calls.admin, 0);
  assert.equal(state.calls.rpc.length, 0);
});

test("play heartbeat scopes its RPC to the authenticated player and maps rate limits", async () => {
  const state = setup({ rpcError: { message: "heartbeat_too_soon" } });
  const handler = loadHandler("play/sessions/[sessionId]/heartbeat.ts", state.deps);
  const res = response();
  await handler(request({ query: { sessionId } }), res);
  assert.equal(res.statusCode, 429);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls.rpc[0])), {
    name: "heartbeat_game_play_session",
    args: { p_player_id: playerId, p_session_id: sessionId }
  });
  assert.doesNotMatch(JSON.stringify(res.payload), /heartbeat_too_soon/);
});

test("play session end scopes rewards and closure to the authenticated player", async () => {
  const state = setup({ rpcData: [{ active_seconds: 92, xp_awarded: 15, quest_rewards: [] }] });
  const handler = loadHandler("play/sessions/[sessionId]/end.ts", state.deps);
  const res = response();
  await handler(request({ query: { sessionId } }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls.rpc[0])), {
    name: "end_game_play_session",
    args: { p_player_id: playerId, p_session_id: sessionId }
  });
  assert.equal(res.payload.xpAwarded, 15);
});

test("arena vote rejects invalid choice and unauthenticated callers before RPC", async () => {
  for (const [req, expected, user] of [
    [request({ query: { sessionId }, body: { choice: "maybe" } }), 400, { id: playerId }],
    [request({ query: { sessionId }, body: { choice: "left" } }), 401, null]
  ]) {
    const state = setup({ user });
    const handler = loadHandler("arena/sessions/[sessionId]/vote.ts", state.deps);
    const res = response();
    await handler(req, res);
    assert.equal(res.statusCode, expected);
    assert.equal(state.calls.rpc.length, 0);
  }
});

test("arena vote binds player identity and only accepts the documented choice set", async () => {
  const state = setup({ rpcData: "vote-123" });
  const handler = loadHandler("arena/sessions/[sessionId]/vote.ts", state.deps);
  const res = response();
  await handler(request({ query: { sessionId }, body: { choice: "right", feedback: "Good pacing" } }), res);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls.rpc[0])), {
    name: "record_playtest_vote",
    args: { p_session_id: sessionId, p_player_id: playerId, p_choice: "right", p_feedback: "Good pacing" }
  });
});

test("arena phase rejects invalid actions and binds session events to the authenticated player", async () => {
  const invalid = setup();
  const invalidHandler = loadHandler("arena/sessions/[sessionId]/phase.ts", invalid.deps);
  const invalidRes = response();
  await invalidHandler(request({ query: { sessionId }, body: { side: "middle", action: "start" } }), invalidRes);
  assert.equal(invalidRes.statusCode, 400);
  assert.equal(invalid.calls.rpc.length, 0);

  const state = setup();
  const handler = loadHandler("arena/sessions/[sessionId]/phase.ts", state.deps);
  const res = response();
  await handler(request({ query: { sessionId }, body: { side: "left", action: "complete" } }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(state.calls.rpc[0])), {
    name: "record_playtest_phase",
    args: { p_session_id: sessionId, p_player_id: playerId, p_side: "left", p_action: "complete" }
  });
});
