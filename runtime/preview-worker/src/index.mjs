import { buildPreviewCsp, safeObjectPath, verifyPreviewHost } from "./security.mjs";

function response(status, message, extraHeaders = {}) {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...extraHeaders
    }
  });
}

async function lookupVersion(env, versionId, gameId, tokenScope) {
  const url = new URL("/rest/v1/game_versions", env.SUPABASE_URL);
  url.searchParams.set("select", "status,inspected_object_key");
  url.searchParams.set("id", "eq." + versionId);
  url.searchParams.set("game_id", "eq." + gameId);
  url.searchParams.set("limit", "1");
  const result = await fetch(url, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(4000),
    cf: { cacheTtl: 0, cacheEverything: false }
  });
  if (!result.ok) throw new Error("version_lookup_failed");
  const rows = await result.json();
  if (!Array.isArray(rows) || rows.length !== 1) return null;
  const row = rows[0];
  const allowedStatuses = tokenScope === "reviewer" ? ["in_review"] : tokenScope === "arena" ? ["preview_ready", "approved", "published", "superseded"] : tokenScope === "player" ? ["published"] : ["preview_ready"];
  if (!allowedStatuses.includes(row.status) || typeof row.inspected_object_key !== "string") return null;
  if (tokenScope === "player") {
    const gameUrl = new URL("/rest/v1/games", env.SUPABASE_URL);
    gameUrl.searchParams.set("select", "id");
    gameUrl.searchParams.set("id", "eq." + gameId);
    gameUrl.searchParams.set("status", "eq.published");
    gameUrl.searchParams.set("published_version_id", "eq." + versionId);
    gameUrl.searchParams.set("limit", "1");
    const gameResponse = await fetch(gameUrl, { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY }, signal: AbortSignal.timeout(4000), cf: { cacheTtl: 0, cacheEverything: false } });
    if (!gameResponse.ok) throw new Error("published_game_lookup_failed");
    const games = await gameResponse.json();
    if (!Array.isArray(games) || games.length !== 1) return null;
  }
  if (tokenScope === "arena") {
    const battleUrl = new URL("/rest/v1/playtest_battles", env.SUPABASE_URL);
    battleUrl.searchParams.set("select", "id");
    battleUrl.searchParams.set("status", "eq.open");
    battleUrl.searchParams.set("game_id", "eq." + gameId);
    battleUrl.searchParams.set("or", "(version_a_id.eq." + versionId + ",version_b_id.eq." + versionId + ")");
    battleUrl.searchParams.set("limit", "1");
    const battleResponse = await fetch(battleUrl, { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY }, signal: AbortSignal.timeout(4000), cf: { cacheTtl: 0, cacheEverything: false } });
    if (!battleResponse.ok) throw new Error("arena_battle_lookup_failed");
    const battles = await battleResponse.json();
    if (!Array.isArray(battles) || battles.length === 0) return null;
  }
  if (!row.inspected_object_key.startsWith("games/" + gameId + "/versions/" + versionId + "/")) return null;
  return row;
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") return response(405, "Method not allowed");
    if (!env.INSPECTED_BUILDS || !env.PREVIEW_SIGNING_SECRET || !env.PREVIEW_BASE_DOMAIN || !env.APP_BASE_DOMAIN || !env.PREVIEW_PARENT_ORIGINS || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      return response(503, "Preview runtime is not configured");
    }

    let token;
    let assetPath;
    let csp;
    try {
      token = await verifyPreviewHost(new URL(request.url).hostname, {
        baseDomain: env.PREVIEW_BASE_DOMAIN,
        appBaseDomain: env.APP_BASE_DOMAIN,
        secret: env.PREVIEW_SIGNING_SECRET
      });
      assetPath = safeObjectPath(new URL(request.url).pathname);
    } catch {
      return response(403, "Invalid or expired preview access");
    }

    try {
      csp = buildPreviewCsp(env.PREVIEW_PARENT_ORIGINS);
    } catch {
      return response(503, "Preview runtime is not configured");
    }

    let version;
    try {
      version = await lookupVersion(env, token.versionId, token.gameId, token.scope);
    } catch {
      return response(503, "Preview authorization is temporarily unavailable");
    }
    if (!version) return response(404, "Preview version is unavailable");

    const key = version.inspected_object_key + assetPath;
    let object;
    try {
      if (request.method === "HEAD") {
        // R2 head() returns metadata without opening an asset body stream.
        object = await env.INSPECTED_BUILDS.head(key);
      } else {
        // If-Range is evaluated against the immutable object's current strong
        // ETag. A mismatch (including a weak ETag or date validator) safely
        // falls back to a full response; an exact match may use the byte range.
        let honorRange = request.headers.has("Range");
        if (honorRange && request.headers.has("If-Range")) {
          const validator = await env.INSPECTED_BUILDS.head(key);
          if (!validator) return response(404, "Preview asset not found");
          const ifRange = request.headers.get("If-Range")?.trim();
          const currentEtag = validator.httpEtag;
          const isStrongEtag = typeof currentEtag === "string" &&
            currentEtag.startsWith('"') &&
            currentEtag.endsWith('"');
          honorRange = isStrongEtag && ifRange === currentEtag;
        }
        const options = honorRange ? { range: request.headers } : undefined;
        object = await env.INSPECTED_BUILDS.get(key, options);
      }
    } catch (error) {
      if (request.method === "GET" && error instanceof Error && error.message.endsWith("(10039)")) {
        try {
          const metadata = await env.INSPECTED_BUILDS.head(key);
          if (!metadata) return response(404, "Preview asset not found");
          if (!Number.isSafeInteger(metadata.size) || metadata.size < 0) {
            return response(502, "Preview storage returned invalid object metadata");
          }
          return response(416, "Requested byte range is not satisfiable", {
            "Accept-Ranges": "bytes",
            "Content-Range": "bytes */" + metadata.size
          });
        } catch {
          return response(503, "Preview storage is temporarily unavailable");
        }
      }
      return response(503, "Preview storage is temporarily unavailable");
    }
    if (!object) return response(404, "Preview asset not found");
    if (!Number.isSafeInteger(object.size) || object.size < 0) {
      return response(502, "Preview storage returned invalid object metadata");
    }

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("ETag", object.httpEtag);
    headers.set("Cache-Control", "private, no-store, max-age=0");
    headers.set("Content-Security-Policy", csp);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Accept-Ranges", "bytes");
    // R2 metadata includes the full object size; expose it for ordinary GET
    // and HEAD responses so clients can determine the representation length.
    headers.set("Content-Length", String(object.size));
    if (assetPath.toLowerCase().endsWith(".html")) {
      headers.set("Content-Type", "text/html; charset=utf-8");
    }

    let status = 200;
    const range = object.range;
    if (range) {
      const validRange = Number.isSafeInteger(range.offset) &&
        Number.isSafeInteger(range.length) &&
        Number.isSafeInteger(object.size) &&
        range.offset >= 0 &&
        range.length > 0 &&
        range.offset + range.length <= object.size;
      if (!validRange) {
        // Never label a possibly partial R2 body as a complete 200 response.
        return response(502, "Preview storage returned invalid range metadata");
      }
      if (request.method === "GET") {
        const end = range.offset + range.length - 1;
        headers.set("Content-Range", "bytes " + range.offset + "-" + end + "/" + object.size);
        headers.set("Content-Length", String(range.length));
        status = 206;
      }
    }
    return new Response(request.method === "HEAD" ? null : object.body, {
      status,
      headers
    });
  }
};
