import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../src/app/api");

function route(path) {
  return readFileSync(resolve(root, path), "utf8");
}

function position(source, expression, label) {
  const index = source.search(expression);
  assert.notEqual(index, -1, `missing ${label}`);
  return index;
}

const routes = {
  upload: route("studio/games/[gameId]/uploads/route.ts"),
  complete: route("studio/versions/[versionId]/complete/route.ts"),
  submit: route("studio/versions/[versionId]/submit/route.ts"),
  review: route("review/versions/[versionId]/decision/route.ts"),
  publish: route("studio/versions/[versionId]/publish/route.ts"),
  rollback: route("studio/games/[gameId]/rollback/route.ts")
};

test("all release mutation routes reject cross-origin requests before authentication", () => {
  for (const [name, source] of Object.entries(routes)) {
    const origin = position(source, /request\.headers\.get\(["']origin["']\)/, `${name}: Origin header`);
    const originCheck = position(source, /origin !== new URL\(request\.url\)\.origin/, `${name}: same-origin check`);
    const auth = position(source, /\.auth\.getUser\(\)/, `${name}: authenticated identity`);
    assert.ok(origin < originCheck, `${name}: read Origin before checking it`);
    assert.ok(originCheck < auth, `${name}: authenticate before enforcing same-origin policy`);
  }
});

test("upload intent is restricted to approved developers owning an eligible game", () => {
  const source = routes.upload;
  assert.match(source, /role === "developer" \|\| role === "admin"/);
  assert.match(source, /\.eq\("owner_id", user\.id\)/);
  assert.match(source, /MAX_UPLOAD_BYTES = 100 \* 1024 \* 1024/);
  assert.match(source, /!\/\\.zip\$\/i\.test\(body\.filename\)/);
  assert.match(source, /consume_game_upload_quota/);
  assert.match(source, /create_game_upload_intent/);
  assert.match(source, /createPresignedPutUrl\(data\.object_key\)/);
  assert.ok(
    position(source, /\.eq\("owner_id", user\.id\)/, "game ownership check")
      < position(source, /createPresignedPutUrl\(data\.object_key\)/, "presigned upload URL")
  );
});

test("upload completion verifies expiry and exact object size before idempotent finalization", () => {
  const source = routes.complete;
  assert.match(source, /headR2Object\(version\.original_object_key\)/);
  assert.match(source, /object\.size !== version\.upload_expected_size_bytes/);
  assert.match(source, /version\.status === "uploaded"/);
  assert.match(source, /version\.status !== "upload_pending"/);
  assert.match(source, /Date\.parse\(version\.upload_expires_at\) < Date\.now\(\)/);
  assert.match(source, /finalize_game_upload/);
  assert.ok(
    position(source, /headR2Object\(version\.original_object_key\)/, "R2 HEAD verification")
      < position(source, /finalize_game_upload/, "idempotent finalization RPC")
  );
});

test("creator submission delegates state transition to the guarded database RPC", () => {
  const source = routes.submit;
  assert.match(source, /role === "developer" \|\| role === "admin"/);
  assert.match(source, /game\.owner_id !== user\.id/);
  assert.match(source, /submit_game_version_for_review/);
  assert.match(source, /p_actor_id: user\.id/);
  assert.match(source, /p_changelog: changelog/);
});

test("review decisions require reviewer or admin and use the audited review RPC", () => {
  const source = routes.review;
  assert.match(source, /role === "reviewer" \|\| role === "admin"/);
  assert.match(source, /\["technical", "safety", "learning_quality"\]/);
  assert.match(source, /\["approved", "rejected", "changes_requested"\]/);
  assert.match(source, /record_game_version_review/);
  assert.match(source, /p_reviewer_id: user\.id/);
});

test("publish and rollback are owner/admin scoped and use atomic database transitions", () => {
  assert.match(routes.publish, /role === "developer" \|\| role === "admin"/);
  assert.match(routes.publish, /game\.owner_id !== user\.id/);
  assert.match(routes.publish, /publish_game_version/);
  assert.match(routes.publish, /p_actor_id: user\.id/);

  assert.match(routes.rollback, /role === "developer" \|\| role === "admin"/);
  assert.match(routes.rollback, /game\.owner_id !== user\.id/);
  assert.match(routes.rollback, /targetVersionId/);
  assert.match(routes.rollback, /rollback_game_release/);
  assert.match(routes.rollback, /p_actor_id: user\.id/);
});
