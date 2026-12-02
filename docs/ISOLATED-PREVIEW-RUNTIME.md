# GAME9K isolated HTML5 preview runtime

## Architecture

The Studio application does not serve untrusted HTML5 build files. A logged-in developer requests a preview token from the Next.js API after the API verifies the developer role, game ownership and `preview_ready` version status.

The API returns a short-lived signed capability URL on a dedicated wildcard subdomain, for example:

`https://g<game-id>.v<version-id>.e<expiry>.p.s<signature>.preview.game9k.com/index.html`

The Cloudflare Worker verifies the HMAC signature on every request, checks the current version and publication/battle state in Supabase according to the token scope, and reads only the corresponding prefix from the private inspected R2 bucket. The Worker serves assets on the preview origin with restrictive browser security headers. The main application never proxies or executes uploaded game code.

## Capability scopes and revocation

The hostname signature binds the game ID, version ID, expiry and scope. The scope is not interchangeable:

- **Developer (`p`):** the Studio API issues a five-minute capability after checking developer/admin role, game ownership and `preview_ready` status. The Worker rechecks that the version remains `preview_ready` on every asset request.
- **Reviewer (`r`):** the review API issues a five-minute capability after checking reviewer/admin role, `in_review` status and that the reviewer is not the game owner. The Worker rechecks `in_review` on every asset request.
- **Arena (`a`):** the Worker accepts capabilities for up to ten minutes and requires an allowed version lifecycle status plus at least one currently open battle for the same game that includes the version.
- **Player (`l`):** the player URL helper issues a 30-minute capability. The Worker requires the version to remain `published` and verifies that the game's current `published_version_id` still points to that exact version on every asset request.

The Worker rejects developer, reviewer and arena expiries more than ten minutes in the future, and player expiries more than 30 minutes in the future. Expired tokens are rejected. Version status changes, publication pointer changes and battle closure revoke the corresponding capability on subsequent requests.

## Browser isolation and site boundary

The Studio embeds the preview in an iframe with:

- `sandbox="allow-scripts"`
- no `allow-top-navigation`, `allow-popups`, `allow-downloads` or form submission permission
- `referrerpolicy="no-referrer"`
- fullscreen permission only

The preview must be a **different site** from the Studio application, using a separate registrable domain (for example, `game9k.com` for the app and an independently owned domain such as `game9k-preview.net` for preview). A sibling such as `preview.game9k.com` is only cross-origin, not cross-site. Cross-origin separation prevents the preview from reading the parent DOM, but it does not prevent cookies scoped to `.game9k.com` from being sent to, or set by, the preview subdomain. Host-only cookies for `game9k.com` are not sent to `preview.game9k.com`.

**Production security requirement:** configure `APP_BASE_DOMAIN` to the application's registrable domain (for example, `game9k.com`) and `PREVIEW_BASE_DOMAIN` to a domain under a separately owned registrable domain (for example, `preview.game9k-preview.net`). The web token issuer and Worker reject equal domains and parent/child subdomain relationships. This is a conservative boundary check, not a Public Suffix List implementation: operators must supply the actual registrable domain in `APP_BASE_DOMAIN`. Never configure a sibling subdomain as the preview domain. Do not put secrets, privileged APIs or sensitive user data on the preview site. Confirm actual cookie attributes in browser developer tools before enabling untrusted public uploads.

The Worker applies a restrictive Content Security Policy, including a document-level `sandbox` directive that prevents top-level navigation, popups, downloads and form submission even if a preview URL is opened outside the intended player iframe. The policy retains only `allow-scripts`. It deliberately withholds `allow-same-origin` and `allow-pointer-lock`, as well as top-level navigation, popups, downloads and form submission. The resulting opaque iframe origin prevents the uploaded game from using same-origin storage or DOM access even within its own preview host; games requiring those capabilities must go through a separately reviewed policy change. It also disables camera/microphone/geolocation/payment/USB permissions, rejects non-GET/HEAD requests, disables caching and validates every requested asset path. GET requests support a single HTTP byte range through the R2 Workers API, including `206 Partial Content` and `416 Range Not Satisfiable`; `HEAD` remains metadata-only and does not open an asset body stream. The CSP intentionally blocks remote scripts and network APIs by default. Games that depend on external services will need an explicit reviewed allowlist in a future policy.

This is browser-origin isolation, not a full hostile-code execution sandbox.

## Required configuration

### Web application secrets

Add to the web runtime (not `NEXT_PUBLIC_*`):

- `APP_BASE_DOMAIN`: the application's registrable domain (not `www` or another subdomain).
- `PREVIEW_BASE_DOMAIN`: the preview host/base domain on a separate registrable domain from `APP_BASE_DOMAIN`.
- `PREVIEW_SIGNING_SECRET`: at least 32 random bytes, identical to the Worker secret.

### Cloudflare Worker

See `runtime/preview-worker/wrangler.toml`. Required secrets:

- `PREVIEW_SIGNING_SECRET`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

The Worker also needs a private R2 binding to the inspected bucket. Its R2 token/binding must not grant access to the quarantine bucket.

### DNS and route

- Configure a proxied wildcard DNS record for the selected dedicated preview domain.
- Configure the matching wildcard Worker route.
- Ensure the wildcard certificate covers the generated preview hostnames.
- Set `PREVIEW_PARENT_ORIGINS` to the exact HTTPS Studio origins, comma-separated. No wildcard origins are accepted.

## Deployment

1. Apply the existing GAME9K database migrations, including the ZIP inspection migration.
2. Select and verify a preview registrable domain separate from the application's registrable domain.
3. Configure the private inspected R2 bucket binding in Wrangler.
4. Set Worker secrets and exact parent origins.
5. Deploy the Worker from `runtime/preview-worker`.
6. Configure the web secrets and deploy the Next.js application.
7. Verify in browser developer tools that no application session cookie is sent to the preview host and that preview content cannot set or overwrite application-domain cookies.
8. Test with a disposable HTML5 ZIP containing root `index.html`, one JS file and one image.
9. Confirm that the preview loads, that the preview site is cross-site from the Studio, and that direct requests after expiry or relevant version/publication/battle state changes are rejected.

The repository changes do not deploy Cloudflare DNS, Worker secrets, R2 bindings or the production web application automatically.
