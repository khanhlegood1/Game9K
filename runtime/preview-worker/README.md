# GAME9K isolated preview runtime

This Cloudflare Worker serves inspected HTML5 files from a private R2 bucket on a dedicated wildcard origin. It is not the main GAME9K origin and does not receive host-only GAME9K authentication cookies.

## Security model

- Studio issues a five-minute HMAC-SHA256 developer capability after authenticating the developer and checking game ownership and `preview_ready` status.
- Review issues a five-minute reviewer capability after checking reviewer role, `in_review` status and that the reviewer is not the game owner.
- Published-player capabilities are issued for 30 minutes. Arena capabilities are limited to 10 minutes by the Worker verifier.
- The host encodes game ID, version ID, expiry, scope and a truncated 128-bit signature in separate DNS labels. The signature is checked on every asset request.
- The Worker enforces both token scope and current database state on every request:
  - **Developer:** version must remain `preview_ready`.
  - **Reviewer:** version must remain `in_review`.
  - **Arena:** version must be in an allowed preview/review lifecycle state and must belong to at least one currently open battle for that game.
  - **Player:** version must remain `published`, and the game's current `published_version_id` must still point to that exact version.
- Changing the relevant version, game publication pointer or battle state revokes subsequent requests. Expired capabilities are rejected independently of database state.
- The Worker reads only the configured private inspected R2 bucket. No public bucket URL is exposed.
- Only GET and HEAD are accepted. Paths are decoded once and traversal, backslashes, control characters and malformed encodings are rejected.
- Responses use a restrictive CSP with `sandbox allow-scripts` only, no-store caching, no-referrer and disabled sensitive browser permissions. The CSP and iframe both withhold same-origin, pointer-lock, top-navigation, popups, downloads and forms.
- The Studio iframe is sandboxed on a different origin. The Worker requires `APP_BASE_DOMAIN` and rejects preview domains equal to, or nested under/above, that configured application domain.

**Production requirement:** set `APP_BASE_DOMAIN` to the application's registrable domain and `PREVIEW_BASE_DOMAIN` to a separately owned registrable domain before serving untrusted public uploads. The operator must provide the actual registrable domain; the code intentionally does not guess public-suffix boundaries. A sibling subdomain is cross-origin but not cross-site. For development on the current sibling subdomain, verify that auth/session cookies are host-only and that no sensitive cookie uses `Domain=game9k.com` or `.game9k.com`. Check actual cookie attributes in browser developer tools. The preview must not receive or be able to set application-domain session cookies.

This is browser-origin isolation, not a full hostile-code execution sandbox. Do not put secrets, user data or privileged APIs on the preview site.

## Capability lifetimes

The API currently issues five-minute URLs for developer and reviewer previews. The player URL helper issues 30-minute URLs. The Worker accepts a maximum future expiry of 10 minutes for developer, reviewer and arena scopes, and 30 minutes for player scope. Keep the issuer lifetime at or below the matching Worker limit.

## Cloudflare setup

1. Create a **private** R2 bucket named `game9k-inspected` (or change the binding's `bucket_name`).
2. Select a preview domain on a separate registrable domain from the GAME9K application domain. Configure its wildcard DNS record through Cloudflare.
3. Add a Worker route matching the selected wildcard preview domain. Configure a wildcard certificate for it.
4. Set secrets:
   - `PREVIEW_SIGNING_SECRET`: random secret of at least 32 bytes.
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
5. Verify `PREVIEW_BASE_DOMAIN` and `PREVIEW_PARENT_ORIGINS` in `wrangler.toml`. Replace the example parent origins with the exact production and staging origins.
6. Deploy from this directory with `npx wrangler deploy`.

The Worker route must not overlap the main application route. Keep the inspected bucket private and do not enable its public development URL.

## Local tests

From this directory:
```sh
npm install
npm test
```

For local development, bind an R2 bucket and set the required secrets with Wrangler. Never commit secret values.
