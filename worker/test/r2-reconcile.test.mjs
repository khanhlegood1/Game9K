import test from "node:test";
import assert from "node:assert/strict";
import { reconcileInspectedObjects } from "../src/r2-reconcile-core.mjs";

const gameId = "21000000-0000-4000-8000-000000000001";
const versionId = "31000000-0000-4000-8000-000000000001";
const prefix = "games/" + gameId + "/versions/" + versionId + "/";
const old = new Date("2026-11-20T00:00:00.000Z");
const now = Date.parse("2026-12-01T00:00:00.000Z");

function adapters(objects, versions) {
  const deleted = [];
  const lookedUp = [];
  return {
    deleted,
    lookedUp,
    listObjects: async () => ({ objects, isTruncated: false }),
    lookupVersion: async (id) => { lookedUp.push(id); return versions[id] ?? null; },
    deleteObjects: async (keys) => { deleted.push(...keys); return { errors: [] }; }
  };
}

test("dry-run reports only aged objects belonging to quarantined versions", async () => {
  const objects = [
    { key: prefix + "index.html", lastModified: old },
    { key: prefix + "assets/game.js", lastModified: old },
    { key: prefix + "recent.js", lastModified: new Date(now - 1000) },
    { key: "games/not-a-uuid/versions/" + versionId + "/x", lastModified: old },
    { key: "games/" + gameId + "/versions/" + versionId + "/../escape", lastModified: old }
  ];
  const a = adapters(objects, {
    [versionId]: { id: versionId, game_id: gameId, status: "quarantined", inspected_object_key: null }
  });
  const result = await reconcileInspectedObjects({ ...a, now, graceMs: 24 * 60 * 60 * 1000 });
  assert.equal(result.mode, "dry_run");
  assert.equal(result.candidateCount, 2);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(a.deleted, []);
  assert.equal(a.lookedUp.length, 1, "version metadata is cached for objects in the same build");
});

test("apply deletes only objects from terminally quarantined versions", async () => {
  const publishedId = "31000000-0000-4000-8000-000000000002";
  const missingId = "31000000-0000-4000-8000-000000000003";
  const objects = [
    { key: prefix + "index.html", lastModified: old },
    { key: "games/" + gameId + "/versions/" + publishedId + "/index.html", lastModified: old },
    { key: "games/" + gameId + "/versions/" + missingId + "/index.html", lastModified: old }
  ];
  const a = adapters(objects, {
    [versionId]: { id: versionId, game_id: gameId, status: "quarantined" },
    [publishedId]: { id: publishedId, game_id: gameId, status: "published" }
  });
  const result = await reconcileInspectedObjects({ ...a, now, graceMs: 24 * 60 * 60 * 1000, apply: true });
  assert.equal(result.deletedCount, 1);
  assert.deepEqual(a.deleted, [prefix + "index.html"]);
});

test("paginates listing and passes continuation token", async () => {
  const tokens = [];
  const a = adapters([], {
    [versionId]: { id: versionId, game_id: gameId, status: "quarantined" }
  });
  a.listObjects = async ({ continuationToken }) => {
    tokens.push(continuationToken ?? null);
    if (!continuationToken) return {
      objects: [{ key: prefix + "a.js", lastModified: old }],
      isTruncated: true, nextToken: "page-2"
    };
    return { objects: [{ key: prefix + "b.js", lastModified: old }], isTruncated: false };
  };
  const result = await reconcileInspectedObjects({ ...a, now, graceMs: 24 * 60 * 60 * 1000 });
  assert.deepEqual(tokens, [null, "page-2"]);
  assert.equal(result.listed, 2);
  assert.equal(result.candidateCount, 2);
});

test("fails closed when listing pagination token or deletion result is unsafe", async () => {
  await assert.rejects(
    reconcileInspectedObjects({
      listObjects: async () => ({ objects: [], isTruncated: true }),
      lookupVersion: async () => null,
      deleteObjects: async () => ({ errors: [] }),
      now, graceMs: 24 * 60 * 60 * 1000
    }),
    /continuation_token_missing/
  );
  const a = adapters([{ key: prefix + "a.js", lastModified: old }], {
    [versionId]: { id: versionId, game_id: gameId, status: "quarantined" }
  });
  a.deleteObjects = async () => ({ errors: [{ Key: prefix + "a.js", Code: "AccessDenied" }] });
  await assert.rejects(
    reconcileInspectedObjects({ ...a, now, graceMs: 24 * 60 * 60 * 1000, apply: true }),
    /delete_incomplete/
  );
});

test("requires at least a 24-hour grace period", async () => {
  await assert.rejects(
    reconcileInspectedObjects({
      listObjects: async () => ({ objects: [] }),
      lookupVersion: async () => null,
      deleteObjects: async () => ({ errors: [] }),
      now, graceMs: 60 * 60 * 1000
    }),
    /grace_period_too_short/
  );
});
