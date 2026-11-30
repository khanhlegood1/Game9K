# GAME9K isolated preview runtime

This Cloudflare Worker serves inspected HTML5 files from a private R2 bucket on a dedicated wildcard origin. It is not the main GAME9K origin and does not receive GAME9K authentication cookies.

## Security model

- Studio creates a five-minute HMAC-SHA256 capability hostname after authenticating the developer and checking game ownership and `preview_ready` status.
- The host encodes game ID, version ID, expiry and a truncated 128-bit signature in separate DNS labels. The signature is checked on every asset request.
- The Worker also checks the current Supabase version status on every request. A developer preview is served only while the version is `preview_ready`; a reviewer capability is served only while the version is `in_review`. Other states revoke access.
- The Worker reads only the configured private inspected R2 bucket. No public bucket URL is exposed.
- Only GET and HEAD are accepted. Paths are decoded once and traversal, backslashes, control characters and malformed encodings are rejected.
- Responses use a restrictive CSP, no-store caching, no-referrer and disabled sensitive browser permissions.
- The Studio iframe is sandboxed on a different registrable origin. It allows scripts and same-origin behavior only within the isolated preview origin; it does not allow top navigation, popups or access to the GAME9K origin.

This is a browser isolation boundary, not a full hostile-code execution sandbox. Do not put secrets, user data or privileged APIs on the preview origin.

## Cloudflare setup

1. Create a **private** R2 bucket named `game9k-inspected` (or change the binding's `bucket_name`).
2. Create a wildcard DNS record for `*.preview.game9k.com` proxied through Cloudflare.
3. Add a Worker route `*.preview.game9k.com/*` pointing to this Worker. Configure a wildcard certificate for the preview subdomain.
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
