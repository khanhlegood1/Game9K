import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../api");
const source = readFileSync(resolve(apiRoot, "[...route].ts"), "utf8");

const handlerNames = [
  "health", "adminAudit", "adminRequeue", "adminRetry", "battleClose",
  "battleSessions", "battles", "leaderboard", "arenaPhase", "arenaVote",
  "enroll", "loyalty", "playEnd", "playHeartbeat", "playStart"
];

function loadDispatcher() {
  const transformed = source
    .replace(/^import type .*?;\s*/gm, "")
    .replace(/^import (\w+) from ["'][^"']+["'];\s*$/gm,
      (_match, name) => "const " + name + " = globalThis.__deps." + name + ";")
    .replace("export default async function handler", "async function handler");
  const compiled = stripTypeScriptTypes(
    transformed + "\nglobalThis.__handler = handler;\n",
    { mode: "strip" }
  );
  const calls = [];
  const deps = Object.fromEntries(handlerNames.map((name) => [
    name,
    async (req, res) => {
      calls.push({ name, method: req.method, query: { ...req.query } });
      res.status(200).json({ selected: name });
    }
  ]));
  const context = { __deps: deps };
  vm.runInNewContext(compiled, context, { filename: "[...route].ts" });
  return { handler: context.__handler, calls };
}

function response() {
  return {
    headers: {},
    statusCode: null,
    payload: undefined,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; }
  };
}

const id = "123e4567-e89b-42d3-a456-426614174000";

const routes = [
  { path: ["health"], name: "health" },
  { path: ["loyalty", "me"], name: "loyalty" },
  { path: ["play", "sessions"], name: "playStart" },
  { path: ["admin", "worker", "audit"], name: "adminAudit" },
  { path: ["arena", "battles"], name: "battles" },
  { path: ["admin", "worker", "versions", id, "requeue"], name: "adminRequeue", param: ["versionId", id] },
  { path: ["admin", "worker", "versions", id, "retry"], name: "adminRetry", param: ["versionId", id] },
  { path: ["arena", "battles", id, "close"], name: "battleClose", param: ["battleId", id] },
  { path: ["arena", "battles", id, "sessions"], name: "battleSessions", param: ["battleId", id] },
  { path: ["arena", "games", id, "leaderboard"], name: "leaderboard", param: ["gameId", id] },
  { path: ["arena", "sessions", id, "phase"], name: "arenaPhase", param: ["sessionId", id] },
  { path: ["arena", "sessions", id, "vote"], name: "arenaVote", param: ["sessionId", id] },
  { path: ["learning-paths", id, "enroll"], name: "enroll", param: ["pathId", id] },
  { path: ["play", "sessions", id, "end"], name: "playEnd", param: ["sessionId", id] },
  { path: ["play", "sessions", id, "heartbeat"], name: "playHeartbeat", param: ["sessionId", id] }
];

test("dispatches every static and dynamic API route to its original handler", async () => {
  const { handler, calls } = loadDispatcher();
  for (const route of routes) {
    const req = { method: "POST", query: { route: route.path } };
    const res = response();
    await handler(req, res);
    assert.equal(res.statusCode, 200, route.path.join("/"));
    assert.deepEqual(res.payload, { selected: route.name }, route.path.join("/"));
    assert.equal(calls.at(-1).name, route.name, route.path.join("/"));
    if (route.param) assert.equal(req.query[route.param[0]], route.param[1]);
  }
  assert.equal(calls.length, 15);
});

test("forwards OPTIONS to the matched handler instead of rejecting by method", async () => {
  const { handler, calls } = loadDispatcher();
  const req = { method: "OPTIONS", query: { route: ["health"] } };
  const res = response();
  await handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "health");
  assert.equal(calls[0].method, "OPTIONS");
});

test("accepts the single-segment Vercel catch-all query representation", async () => {
  const { handler, calls } = loadDispatcher();
  const req = { method: "GET", query: { route: "health" } };
  const res = response();
  await handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(calls[0].name, "health");
});

test("returns a cache-disabled 404 for unknown and malformed dynamic paths", async () => {
  const { handler, calls } = loadDispatcher();
  for (const route of [
    ["not", "a", "route"],
    ["arena", "sessions", "%E0%A4%A", "vote"]
  ]) {
    const res = response();
    await handler({ method: "GET", query: { route } }, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.payload, { error: "API route not found." });
    assert.equal(res.headers["Cache-Control"], "no-store");
  }
  assert.equal(calls.length, 0);
});
