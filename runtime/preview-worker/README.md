# GAME9K isolated preview runtime

This Cloudflare Worker serves inspected HTML5 files from a private R2 bucket on its provider-issued workers.dev origin. Preview capabilities live in one URL path segment (`/p/<signed-token>/...`), avoiding wildcard DNS and keeping untrusted HTML on a separate site from GAME9K.

## Security model

- Studio issues a five-minute HMAC-SHA256 developer capability after authenticating the developer and checking game ownership and `preview_ready` status.
- Review issues a five-minute reviewer capability after checking reviewer role, `in_review` status and that the reviewer is not the game owner.
- Published-player capabilities are issued for 30 minutes. Arena capabilities are limited to 10 minutes by the Worker verifier.
- The path token encodes game ID, version ID, expiry, scope and a truncated 128-bit HMAC-SHA256 signature in one opaque path segment. The signature is checked on every asset request; the token is not placed in DNS labels or query strings.
- The Worker enforces both token scope and current database state on every request:
  - **Developer:** version must remain `preview_ready`.
  - **Reviewer:** version must remain `in_review`.
  - **Arena:** version must be in an allowed preview/review lifecycle state and must belong to at least one currently open battle for that game.
  - **Player:** version must remain `published`, and the game's current `published_version_id` must still point to that exact version.
- Changing the relevant version, game publication pointer or battle state revokes subsequent requests. Expired capabilities are rejected independently of database state.
- The Worker reads only the configured private inspected R2 bucket. No public bucket URL is exposed.
- Only GET and HEAD are accepted. Paths are decoded once and traversal, backslashes, control characters and malformed encodings are rejected.
- Responses use a restrictive CSP with `sandbox allow-scripts` only, no-store caching, no-referrer and disabled sensitive browser permissions. The CSP and iframe both withhold same-origin, pointer-lock, top-navigation, popups, downloads and forms.
- The Studio iframe is sandboxed on the Worker’s separate `workers.dev` site. The API only issues links to the configured canonical `PREVIEW_WORKER_BASE_URL` workers.dev origin.

**Production requirement:** keep the Worker on its `workers.dev` hostname (or another separately registrable site if deliberately configured later). Set the Vercel API environment variable `PREVIEW_WORKER_BASE_URL` to the exact HTTPS workers.dev origin printed by `npx wrangler deploy`. Never point it at the GAME9K application origin.

This is browser-origin isolation, not a full hostile-code execution sandbox. Do not put secrets, user data or privileged APIs on the preview site.

## Capability lifetimes

The API currently issues five-minute URLs for developer and reviewer previews. The player URL helper issues 30-minute URLs. The Worker accepts a maximum future expiry of 10 minutes for developer, reviewer and arena scopes, and 30 minutes for player scope. Keep the issuer lifetime at or below the matching Worker limit.

## Cloudflare setup

1. Create a **private** R2 bucket named `game9k-inspected` (or change the binding's `bucket_name`).
2. Keep `workers_dev = true` in `wrangler.toml`; Cloudflare provisions the workers.dev hostname automatically. No custom DNS record, Namecheap change, Worker route or wildcard certificate is required.
3. Set secrets:
   - `PREVIEW_SIGNING_SECRET`: random secret of at least 32 bytes.
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Verify `PREVIEW_PARENT_ORIGINS` in `wrangler.toml`. The currently assigned Game9K Web Vercel origins are `https://game9k-web-khanhlegood1.vercel.app`, `https://game9k-web-iota.vercel.app` and `https://game9k-web-git-main-khanhlegood1.vercel.app`; keep only origins actually used by the deployed Web app and update this list if Vercel domains change.
5. Deploy from this directory with `npx wrangler deploy`, then copy the exact workers.dev origin into `PREVIEW_WORKER_BASE_URL` in Vercel (all required environments).

Keep the inspected bucket private. Do not configure a custom domain that shares the GAME9K registrable domain.

## Local tests

From this directory:
```sh
npm install
npm test
```

For local development, bind an R2 bucket and set the required secrets with Wrangler. Never commit secret values.
