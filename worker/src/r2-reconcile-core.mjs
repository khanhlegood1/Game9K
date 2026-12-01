const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const OBJECT_KEY = new RegExp("^games/(" + UUID + ")/versions/(" + UUID + ")/.+$");
const DEFAULT_GRACE_MS = 24 * 60 * 60 * 1000;

function parseInspectedObjectKey(key) {
  if (typeof key !== "string") return null;
  const match = OBJECT_KEY.exec(key);
  if (!match) return null;
  const prefix = "games/" + match[1] + "/versions/" + match[2] + "/";
  const relative = key.slice(prefix.length);
  if (relative.split("/").some((part) => !part || part === "." || part === "..") || relative.includes(String.fromCharCode(92))) {
    return null;
  }
  return { gameId: match[1], versionId: match[2], prefix };
}

export async function reconcileInspectedObjects({
  listObjects,
  lookupVersion,
  deleteObjects,
  now = Date.now(),
  graceMs = DEFAULT_GRACE_MS,
  apply = false,
  pageSize = 1000
}) {
  if (typeof listObjects !== "function" || typeof lookupVersion !== "function" ||
      typeof deleteObjects !== "function") throw new Error("r2_reconciliation_dependencies_required");
  if (!Number.isSafeInteger(graceMs) || graceMs < DEFAULT_GRACE_MS) {
    throw new Error("r2_reconciliation_grace_period_too_short");
  }
  const versionCache = new Map();
  const candidates = [];
  let continuationToken;
  let listed = 0;

  do {
    const page = await listObjects({ continuationToken, maxKeys: pageSize });
    if (!page || !Array.isArray(page.objects)) throw new Error("r2_list_response_invalid");
    listed += page.objects.length;
    for (const object of page.objects) {
      const parsed = parseInspectedObjectKey(object?.key);
      const modifiedAt = object?.lastModified instanceof Date
        ? object.lastModified.getTime()
        : Date.parse(object?.lastModified || "");
      if (!parsed || !Number.isFinite(modifiedAt) || modifiedAt > now - graceMs) continue;

      if (!versionCache.has(parsed.versionId)) {
        versionCache.set(parsed.versionId, await lookupVersion(parsed.versionId));
      }
      const version = versionCache.get(parsed.versionId);
      // Missing rows and every state except terminal scanner quarantine are retained.
      if (!version || version.id !== parsed.versionId || version.game_id !== parsed.gameId ||
          version.status !== "quarantined" || version.inspected_object_key != null) continue;
      candidates.push({ key: object.key, versionId: parsed.versionId, lastModified: new Date(modifiedAt).toISOString() });
    }
    if (page.isTruncated && !page.nextToken) throw new Error("r2_list_continuation_token_missing");
    continuationToken = page.isTruncated ? page.nextToken : undefined;
  } while (continuationToken);

  const deleted = [];
  if (apply) {
    for (let offset = 0; offset < candidates.length; offset += 1000) {
      const keys = candidates.slice(offset, offset + 1000).map((item) => item.key);
      const result = await deleteObjects(keys);
      if (result?.errors?.length) {
        throw new Error("r2_reconciliation_delete_incomplete:" + result.errors.length);
      }
      deleted.push(...keys);
    }
  }

  return {
    mode: apply ? "apply" : "dry_run",
    listed,
    candidateCount: candidates.length,
    deletedCount: deleted.length,
    candidates
  };
}
