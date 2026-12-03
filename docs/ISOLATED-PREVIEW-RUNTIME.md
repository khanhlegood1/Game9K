# GAME9K isolated HTML5 preview runtime

## Architecture

The Studio application does not serve untrusted HTML5 build files. A logged-in developer requests a preview capability from the Next.js API after the API verifies the developer role, game ownership and `preview_ready` version status.

The API returns a short-lived signed capability URL on the Cloudflare Worker’s provider-issued `workers.dev` origin:

`https://<worker-subdomain>.<account-subdomain>.workers.dev/p/<signed-token>/index.html`

The token is one opaque path segment containing game ID, version ID, expiry, scope and a truncated HMAC-SHA256 signature. It is not encoded into DNS labels and is not placed in a query string. This removes the need for a custom preview domain, wildcard DNS, a wildcard certificate or any change to the existing Namecheap DNS zone.

The Cloudflare Worker verifies the HMAC signature on every request, checks the current version and publication/battle state in Supabase according to the token scope, and reads only the corresponding prefix from the private inspected R2 bucket. The Worker serves assets on the separate workers.dev site with restrictive browser security headers. The main application never proxies or executes uploaded game code.

## Capability scopes and revocation

The signed token binds the game ID, version ID, expiry and scope. The scope is not interchangeable:

- **Developer (`p`):** Studio API issues a five-minute capability after checking developer/admin role, game ownership and `preview_ready` status. The Worker rechecks that the version remains `preview_ready` on every asset request.
- **Reviewer (`r`):** Review API issues a five-minute capability after checking reviewer/admin role, `in_review` status and that the reviewer is not the game owner. The Worker rechecks `in_review` on every asset request.
- **Arena (`a`):** Worker accepts capabilities for up to ten minutes and requires an allowed version lifecycle status plus at least one currently open battle for the same game that includes the version.
- **Player (`l`):** Player URL helper issues a 30-minute capability. Worker requires the version to remain `published` and verifies that the game's current `published_version_id` still points to that exact version on every asset request.

Worker rejects developer, reviewer and arena expiries more than ten minutes in the future, and player expiries more than 30 minutes in the future. Expired tokens are rejected. Version status changes, publication pointer changes and battle closure revoke the corresponding capability on subsequent requests.

## Browser isolation and site boundary

The Studio embeds preview in an iframe with:

- `sandbox="allow-scripts"`
- no `allow-top-navigation`, `allow-popups`, `allow-downloads` or form submission permission
- `referrerpolicy="no-referrer"`
- fullscreen permission only

The preview runs on Cloudflare's `workers.dev` site, which is separate from the GAME9K application’s registrable domain. Do not attach a custom domain sharing the GAME9K registrable domain. The API issuer validates that `PREVIEW_WORKER_BASE_URL` is an HTTPS `workers.dev` origin, not the application origin. Host-only GAME9K cookies are not sent to this unrelated site.

The Worker applies a restrictive Content Security Policy, including a document-level `sandbox` directive that retains only `allow-scripts`. It deliberately withholds `allow-same-origin`, pointer lock, top-level navigation, popups, downloads and form submission. The resulting opaque iframe origin prevents the uploaded game from using same-origin storage or DOM access even within its own preview host; games requiring those capabilities must go through a separately reviewed policy change. It also disables camera/microphone/geolocation/payment/USB permissions, rejects non-GET/HEAD requests, disables caching and validates every requested asset path. GET requests support a single HTTP byte range through the R2 Workers API, including `206 Partial Content` and `416 Range Not Satisfiable`; `HEAD` remains metadata-only and does not open an asset body stream. The CSP intentionally blocks remote scripts and network APIs by default. Games that depend on external services will need an explicit reviewed allowlist in a future policy.

This is browser-origin isolation, not a full hostile-code execution sandbox.

## Required configuration

### Web/API runtime

Add to the server runtime (never `NEXT_PUBLIC_*`):

- `PREVIEW_SIGNING_SECRET`: at least 32 random bytes, identical to the Worker secret.
- `PREVIEW_WORKER_BASE_URL`: exact HTTPS workers.dev origin printed by Wrangler after deployment; no path, query or fragment.

Do not configure the URL until the Worker has been deployed and its actual hostname is known. Do not invent or guess the account subdomain.

### Cloudflare Worker

See `runtime/preview-worker/wrangler.toml`. Keep `workers_dev = true`. Required secrets:

- `PREVIEW_SIGNING_SECRET`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

The Worker also needs a private R2 binding to the inspected bucket. Its R2 token/binding must not grant access to the quarantine bucket. `PREVIEW_PARENT_ORIGINS` must list the exact HTTPS Studio origins, comma-separated. The current Vercel project has these assigned Web origins: `https://game9k-web-khanhlegood1.vercel.app`, `https://game9k-web-iota.vercel.app` and `https://game9k-web-git-main-khanhlegood1.vercel.app`. Remove any origin not actually used by the deployed Web app and update the list whenever Vercel project domains change.

## Deployment

1. Create the private inspected-build R2 bucket matching `bucket_name` in Wrangler.
2. Set Worker secrets with `npx wrangler secret put`; never commit secret values.
3. Verify `PREVIEW_PARENT_ORIGINS` in `wrangler.toml` against actual production/staging origins.
4. Deploy from `runtime/preview-worker/` using `npx wrangler deploy`; Wrangler provisions the workers.dev hostname.
5. Copy the exact deployed origin into `PREVIEW_WORKER_BASE_URL` in the Web/API server environment. Set the same `PREVIEW_SIGNING_SECRET` in the issuer and Worker.
6. Verify the Web/API deployment and test with a disposable HTML5 ZIP containing root `index.html`, one JS file and one image.
7. Confirm the preview loads, that its site differs from the Studio site, and that direct requests after expiry or relevant version/publication/battle state changes are rejected.

No Namecheap DNS records or root-domain settings need to change for this architecture. The repository changes do not deploy the Worker, provision R2, configure Worker secrets or set Vercel environment variables automatically.
