# GAME9K isolated HTML5 preview runtime

## Architecture

The Studio application does not serve untrusted HTML5 build files. A logged-in developer requests a preview token from the Next.js API after the API verifies the developer role, game ownership and `preview_ready` version status.

The API returns a five-minute signed capability URL on a dedicated wildcard subdomain, for example:

`https://g<game-id>.v<version-id>.e<expiry>.s<signature>.preview.game9k.com/index.html`

The Cloudflare Worker verifies the HMAC signature on every request, checks the current version status in Supabase, and reads only the corresponding prefix from the private inspected R2 bucket. The Worker serves assets on the preview origin with restrictive browser security headers. The main application never proxies or executes uploaded game code.

## Browser isolation

The Studio embeds the preview in an iframe with:

- `sandbox="allow-scripts allow-same-origin allow-pointer-lock"`
- no `allow-top-navigation`, `allow-popups), `allow-downloads` or form submission permission
- `referrerpolicy="no-referrer")
- fullscreen permission only

The preview origin is a separate origin from the GAME9K application. `allow-same-origin` is used so HTML5 games can load same-origin assets and use normal browser storage within their own isolated origin. It does not grant access to the parent application DOM or its host-only cookies.

The preview Worker applies a restrictive Content Security Policy, including a document-level `sandbox` directive that prevents top-level navigation, popups, downloads and form submission even if a preview URL is opened outside the intended player iframe. The policy retains only the `allow-scripts`, `allow-same-origin` and `allow-pointer-lock` capabilities required by the isolated HTML5 runtime. It also disables camera/microphone/geolocation/payment/USB permissions, rejects non-GET/HEAD requests, disables caching and validates every requested asset path. GET requests support a single HTTP byte range through the R2 Workers API, including `206 Partial Content` and `416 Range Not Satisfiable`; `HEAD` remains metadata-only and does not open an asset body stream. The CSP intentionally blocks remote scripts and network APIs by default. Games that depend on external services will need an explicit reviewed allowlist in a future policy.

This is browser-origin isolation, not a full hostile-code execution sandbox. Do not place secrets, privileged APIs or sensitive user data on the preview origin.

## Required configuration

### Web application secrets

Add to the web runtime (not `NEXT_PUBLIC_*`):

- `PREVIEW_BASE_DOMAIN=preview.game9k.com`
- `PREVIEW_SIGNING_SECRET`: at least 32 random bytes, identical to the Worker secret.

### Cloudflare Worker

See `runtime/preview-worker/wrangler.toml`. Required secrets:

- `PREVIEW_SIGNING_SECRET`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

The Worker also needs a private R2 binding to the inspected bucket. Its R2 token/binding must not grant access to the quarantine bucket.

### DNS and route

- Configure a proxied wildcard DNS record for `*.preview.game9k.com`.
- Configure the Worker route `*.preview.game9k.com/*`.
- Ensure the wildcard certificate covers the generated preview hostnames.
- Set `PREVIEW_PARENT_ORIGINS` to the exact HTTPS Studio origins, comma-separated. No wildcard origins are accepted.

## Revocation and expiration

Preview capability hostnames expire after five minutes. The Worker also checks that the version remains in `preview_ready` on each asset request, so changing the version status revokes subsequent requests immediately. Browser responses are `no-store`.

## Deployment

1. Apply the existing GAME9K database migrations, including the ZIP inspection migration.
2. Configure the private inspected R2 bucket binding in Wrangler.
3. Set Worker secrets and exact parent origins.
4. Deploy the Worker from `runtime/preview-worker`.
5. Configure the web secrets and deploy the Next.js application.
6. Test with a disposable HTML5 ZIP containing root `index.html`, one JS file and one image.
7. Confirm that the preview loads, that the preview origin differs from the Studio origin, and that direct requests after expiry or version status change return 403/404.

The repository changes do not deploy Cloudflare DNS, Worker secrets, R2 bindings or the production web application automatically.
