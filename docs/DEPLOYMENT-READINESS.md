# GAME9K deployment readiness

This is an operational checklist for deploying the current repository. It separates the Next.js app, Supabase database/Auth, the Node.js ZIP worker, Cloudflare R2 and the isolated preview Worker. A successful GitHub Actions run does not provision or configure any of those external services.

## 1. Deployment topology

| Component | Runtime | Responsibility | Deployment state |
|---|---|---|---|
| Static prototype | GitHub Pages | Root `index.html` only | Workflow exists; not the Next.js app |
| Web application | Node.js 22 / Next.js standalone | Player, creator and admin web/API routes | `apps/web/Dockerfile` and Compose service included; Vercel/Coolify deployment not verified |
| Database and Auth | Supabase | PostgreSQL, migrations, RLS, email/password Auth | Hosted `Game9K` project is active; 29 migrations applied; Auth configuration and app connectivity not yet E2E-verified |
| Upload storage | Cloudflare R2 private bucket | Raw ZIP quarantine | Integration exists; bucket/credentials not verified |
| ZIP inspection | Long-running Node.js 22 container | Claim uploads, inspect/extract ZIPs, write inspected objects | Dockerfile and Compose service included; external credentials required |
| Game preview | Cloudflare Worker + R2 binding | Serve inspected builds on isolated wildcard origin | Worker exists; DNS/route/secrets/binding not deployed |

## 2. Coolify / Docker Compose deployment

The repository root contains `docker-compose.yml`; `apps/web/Dockerfile` builds the Next.js standalone server and `worker/Dockerfile` builds the persistent ZIP inspection process. The default Compose stack includes the `clamav` service alongside `web` and `zip-worker`.

In Coolify:
1. Create a Docker Compose resource connected to this repository and branch.
2. Set the Compose file path to `docker-compose.yml` and the base directory to the repository root.
3. Configure all variables listed below in the Coolify resource environment.
4. Expose the `web` service on internal port `3000` through the Coolify proxy. Do not expose `zip-worker` publicly.
5. Deploy and confirm the web health check at `/api/health` reports HTTP 200.
6. Confirm the `zip-worker` service remains running and its logs show no missing environment variables.

Important build-time behavior: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_SITE_URL` are passed as Docker build arguments because Next.js embeds public variables in browser bundles. If one changes, rebuild the web image. Never put service-role or R2 credentials in build arguments.

The Compose file expects `SUPABASE_URL` separately for the worker (same project URL as `NEXT_PUBLIC_SUPABASE_URL`). Keep production secrets in Coolify's environment manager, not in the repository.

### Container hardening

The Compose definition applies `init: true`, drops all Linux capabilities and enables `no-new-privileges` for both services. The ZIP worker additionally uses a read-only root filesystem; its only writable path is a 512 MiB `/tmp` tmpfs used for archive download and extraction. The tmpfs is mounted `noexec`, `nosuid` and `nodev`.

The 512 MiB temporary-space ceiling is sized above the configured 100 MiB archive and 250 MiB extracted-content limits, but still needs validation under representative staging workloads. Do not increase archive/extraction limits without revisiting this disk budget. If a Coolify host/runtime rejects these Compose security options, treat that as a deployment blocker rather than silently removing the restrictions.

The web container is not mounted read-only because Next.js runtime behavior and caching must be validated on the target host first. Neither container is privileged, and neither service needs additional Linux capabilities.

## 3. Web application environment

| Variable | Required | Purpose |
|---|---:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL; public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Browser/SSR key; public, protected by RLS |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical HTTPS origin used for signup email callback URLs |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes for current admin/upload server actions | Server-only elevated Supabase key |
| `R2_ACCOUNT_ID` | For uploads | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | For uploads | Restricted R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | For uploads | R2 API token secret |
| `R2_BUCKET_QUARANTINE` | For uploads | Private bucket receiving raw ZIP files |
| `R2_ENDPOINT` | Optional | Defaults to account R2 S3 endpoint |
| `APP_BASE_DOMAIN` | For preview | Application registrable domain, e.g. `game9k.com` (not `www.game9k.com`) |
| `PREVIEW_BASE_DOMAIN` | For preview | Host under a separately owned registrable domain; sibling subdomains are rejected |
| `PREVIEW_SIGNING_SECRET` | For preview | At least 32 random bytes; must match preview Worker secret |

Only the Supabase URL, anon key and canonical site URL are public configuration. Every R2 credential, service-role key and preview signing secret must remain server-only. Do not add a `NEXT_PUBLIC_` prefix to secrets.

For local development, copy `apps/web/.env.example` to `apps/web/.env.local`. Compose deployment uses the Coolify environment, not a committed env file.

## 4. ZIP inspection worker environment

The `zip-worker` Compose service requires:

| Variable | Required | Purpose |
|---|---:|---|
| `SUPABASE_URL` | Yes | Same Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Worker RPC/database access |
| `R2_ACCOUNT_ID` | Yes | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | Yes | R2 access key |
| `R2_SECRET_ACCESS_KEY` | Yes | R2 secret |
| `R2_BUCKET_QUARANTINE` | Yes | Source ZIP bucket |
| `R2_BUCKET_INSPECTED` | Yes | Private extracted-build bucket |
| `R2_ENDPOINT` | Optional | Defaults to account R2 S3 endpoint |
| `WORKER_POLL_INTERVAL_MS` | Optional | Defaults to 5000 |
| `WORKER_MAX_ARCHIVE_BYTES` | Optional | Defaults to 100 MiB |
| `WORKER_MAX_EXTRACTED_BYTES` | Optional | Defaults to 250 MiB |
| `WORKER_MAX_ENTRIES` | Optional | Defaults to 5000 |
| `WORKER_MAX_FILE_BYTES` | Optional | Defaults to 50 MiB |
| `WORKER_MAX_COMPRESSION_RATIO` | Optional | Defaults to 100 |

The worker is a persistent process, not a serverless request handler. It uses temporary disk space while inspecting archives. Configure automatic restart and monitor logs. Production requires `MALWARE_SCAN_MODE=clamd`; the worker defaults to ClamAV in production and refuses to start if production explicitly disables scanning. Development/test may use `disabled`, which records `malware_scan: "not_configured"` and cannot pass the database release gate. The default Compose stack starts ClamAV; there is no optional malware-scanning profile. Complete every check in [ClamAV operations](CLAMAV-OPERATIONS.md) before treating scanning as operational.

## 5. Cloudflare preview Worker

Deploy from `runtime/preview-worker/` using Wrangler. The `wrangler.toml` file declares the `INSPECTED_BUILDS` R2 binding and example variables.

Required Worker secrets:
- `PREVIEW_SIGNING_SECRET` — exactly the same secret configured in the web app.
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Required Worker variables:
- `APP_BASE_DOMAIN` — the application's registrable domain, e.g. `game9k.com`.
- `PREVIEW_BASE_DOMAIN` — a host under a separately owned registrable domain, e.g. `preview.game9k-preview.net`.
- `PREVIEW_PARENT_ORIGINS` — comma-separated exact HTTPS origins allowed to frame preview content. Replace sample origins with actual production/staging origins.

Cloudflare resources:
1. Create a private inspected-build R2 bucket matching `bucket_name` in `wrangler.toml`.
2. Bind it to the Worker as `INSPECTED_BUILDS`. The preview Worker should not receive quarantine-bucket access.
3. Create proxied wildcard DNS for `*.<PREVIEW_BASE_DOMAIN>`; its registrable domain must differ from `APP_BASE_DOMAIN`.
4. Attach the Worker route `*.<PREVIEW_BASE_DOMAIN>/*` and ensure the wildcard certificate covers it.
5. Keep the inspected bucket private; do not enable its public development URL.
6. Deploy with `npx wrangler deploy` and run expiry, revocation and cross-origin iframe checks in [Isolated Preview Runtime](ISOLATED-PREVIEW-RUNTIME.md).

## 6. Supabase setup and migration order

1. The hosted Supabase project named `Game9K` is active and currently records 29 applied migrations, through `require_clean_malware_scan_for_release`.
2. Treat that hosted project as the configured database target, not as proof of a separate staging environment. Provision a dedicated non-production Supabase project before running destructive or malware/EICAR acceptance tests.
3. Configure Auth email/password and the exact Site URL / allowed redirect URL for `/auth/callback` in the intended environment.
4. Run the database/pgTAP suite against a fresh local PostgreSQL/Supabase test environment. GitHub Database CI uses a disposable PostgreSQL database; it does not migrate a hosted project.
5. Verify the intended hosted project separately, including RLS and role behavior. The 29 applied migrations do not verify Auth settings, frontend connectivity, or end-to-end user flows.
6. Confirm signup creates only the player role. Provision developer/admin roles through a trusted operator process; never expose role escalation to clients.
7. Keep service-role credentials out of browser code and rotate any credential that may have been exposed.

Suggested local validation from the repository root, with Supabase CLI installed and local stack running:

```bash
supabase start
supabase db reset
supabase test db
```

Do not run destructive reset commands against a hosted production project.

## 7. Release gates before production traffic

- [ ] Staging Supabase migrations applied and database tests pass.
- [ ] RLS verified as anon, player, developer, reviewer, admin and service role.
- [ ] Signup, email confirmation, login, logout and role provisioning tested.
- [ ] Web app deployed independently from GitHub Pages and uses the intended Supabase project.
- [ ] R2 quarantine/inspected buckets are private; token permissions are least-privilege.
- [ ] R2 CORS allows PUT only from exact web origins and required headers.
- [ ] Quarantine lifecycle/retention policy is configured.
- [ ] ZIP worker is running persistently and processes a disposable valid and invalid ZIP.
- [ ] ClamAV signatures are loaded; staging clean ZIP, EICAR detection and scanner-unavailable retry tests pass; port 3310 remains private.
- [ ] Database release gate rejects unscanned versions and permits only an explicit clean verdict.
- [ ] `APP_BASE_DOMAIN` is the application registrable domain and `PREVIEW_BASE_DOMAIN` belongs to a separate registrable domain.
- [ ] Preview Worker rejects same-site domain configuration; secrets, R2 binding, wildcard DNS, route and parent origins are correct.
- [ ] A preview loads only from the isolated origin; expired/revoked capabilities stop serving assets.
- [ ] Version review, publication and rollback are tested end-to-end.
- [ ] K1 → K2 → K3 → K4 player journey is tested against staging data.
- [ ] Backups, monitoring, alerting, incident response and secret rotation are documented.

## 8. CI interpretation

- Web CI validates typecheck, lint and Next.js production build.
- Worker CI validates worker syntax and archive policy tests.
- Docker CI builds both container images and validates Compose configuration; it does not deploy them.
- Preview Runtime CI validates preview security and web build checks.
- Database CI applies migrations to a fresh PostgreSQL test database and runs pgTAP.
- GitHub Pages deploys the root static prototype only.

A green workflow is evidence for that workflow's checks only. It is not evidence that production secrets, Supabase, R2, DNS, Cloudflare Workers, Coolify or live user journeys are configured.
