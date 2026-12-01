# GAME9K deployment readiness

This is an operational checklist for deploying the current repository. It separates the Next.js app, Supabase database/Auth, the Node.js ZIP worker, Cloudflare R2 and the isolated preview Worker. A successful GitHub Actions run does not provision or configure any of those external services.

## 1. Deployment topology

| Component | Runtime | Responsibility | Deployment state |
|---|---|---|---|
| Static prototype | GitHub Pages | Root `index.html` only | Workflow exists; not the Next.js app |
| Web application | Node.js 22 / Next.js standalone | Player, creator and admin web/API routes | Code exists; hosting must be configured |
| Database and Auth | Supabase | PostgreSQL, migrations, RLS, email/password Auth | Migrations/tests exist; hosted project not verified |
| Upload storage | Cloudflare R2 private bucket | Raw ZIP quarantine | Integration exists; bucket/credentials not verified |
| ZIP inspection | Long-running Node.js 22 process | Claim uploads, inspect/extract ZIPs, write inspected objects | Worker exists; process not deployed |
| Game preview | Cloudflare Worker + R2 binding | Serve inspected builds on isolated wildcard origin | Worker exists; DNS/route/secrets/binding not deployed |

## 2. Web application environment

Copy `web/.env.example` to `web/.env.local` for local development. Configure the same values in the web host's server environment.

| Variable | Required | Purpose |
|---|---:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Browser/SSR key; RLS must protect every exposed table/RPC |
| `NEXT_PUBLIC_SITE_URL` | Yes in deployed environments | Canonical HTTPS origin used to build signup email callback URLs |
| `SUPABASE_SERVICE_ROLE_KEY` | For admin/upload workflows | Server-only elevated Supabase key; never expose to the browser |
| `R2_ACCOUNT_ID` | For uploads | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | For uploads | Restricted R2 API token access key |
| `R2_SECRET_ACCESS_KEY` | For uploads | Restricted R2 API token secret |
| `R2_BUCKET_QUARANTINE` | For uploads | Private bucket receiving raw ZIP files |
| `R2_ENDPOINT` | Optional | Defaults to the account R2 S3 endpoint |
| `PREVIEW_BASE_DOMAIN` | For preview | Dedicated preview domain, e.g. `preview.game9k.com` |
| `PREVIEW_SIGNING_SECRET` | For preview | At least 32 random bytes; must match the Cloudflare Worker secret |

Only the Supabase URL, anon key and canonical site URL are public configuration. Every R2 credential, service-role key and preview signing secret must remain server-only. Do not add a `NEXT_PUBLIC_` prefix to secrets.

## 3. ZIP inspection worker environment

Configure these variables in a separate long-running Node.js service with working directory `worker/`:

| Variable | Required | Purpose |
|---|---:|---|
| `SUPABASE_URL` | Yes | Same Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Worker RPC/database access |
| `R2_ACCOUNT_ID` | Yes | Cloudflare account ID |
| `R2_ACCESS_KEY_ID` | Yes | R2 access key |
| `R2_SECRET_ACCESS_KEY` | Yes | R2 secret |
| `R2_BUCKET_QUARANTINE` | Yes | Source ZIP bucket |
| `R2_BUCKET_INSPECTED` | Yes | Private extracted-build bucket |
| `R2_ENDPOINT` | Optional | Defaults to the account R2 S3 endpoint |
| `WORKER_POLL_INTERVAL_MS` | Optional | Defaults to 5000 |
| `WORKER_MAX_ARCHIVE_BYTES` | Optional | Defaults to 100 MiB |
| `WORKER_MAX_EXTRACTED_BYTES` | Optional | Defaults to 250 MiB |
| `WORKER_MAX_ENTRIES` | Optional | Defaults to 5000 |
| `WORKER_MAX_FILE_BYTES` | Optional | Defaults to 50 MiB |
| `WORKER_MAX_COMPRESSION_RATIO` | Optional | Defaults to 100 |

Start command: `npm start` from `worker/`. Keep this as a persistent process, not a serverless request handler. Configure automatic restart and monitor its logs. The worker currently records `malware_scan: "not_configured"`; do not describe the pipeline as malware-scanned until a scanner is integrated and verified.

## 4. Cloudflare preview Worker

Deploy from `runtime/preview-worker/` using Wrangler. The `wrangler.toml` file declares the `INSPECTED_BUILDS` R2 binding and example variables. Verify the actual values for each environment before deploying.

Required Worker secrets:
- `PREVIEW_SIGNING_SECRET` — exactly the same secret configured in the web app.
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Required Worker variables:
- `PREVIEW_BASE_DOMAIN` — e.g. `preview.game9k.com`.
- `PREVIEW_PARENT_ORIGINS` — comma-separated exact HTTPS origins allowed to frame preview content. Replace the sample production origins with the real production/staging origins.

Cloudflare resources:
1. Create a private inspected-build R2 bucket matching `bucket_name` in `wrangler.toml`.
2. Bind it to the Worker as `INSPECTED_BUILDS`. The preview Worker should not receive quarantine-bucket access.
3. Create a proxied wildcard DNS record for `*.preview.<your-domain>`.
4. Attach the Worker route `*.preview.<your-domain>/*` and ensure the wildcard certificate covers it.
5. Keep the inspected bucket private; do not enable its public development URL.
6. Deploy with `npx wrangler deploy` and run the expiry, revocation and cross-origin iframe checks in [Isolated Preview Runtime](ISOLATED-PREVIEW-RUNTIME.md).

## 5. Supabase setup and migration order

1. Create a non-production Supabase project first.
2. Configure Auth email/password and the exact Site URL / allowed redirect URL for `/auth/callback`.
3. Apply every migration in `supabase/migrations/` in filename order using the Supabase CLI or reviewed SQL deployment process.
4. Run the database/pgTAP suite against a fresh local PostgreSQL/Supabase test environment.
5. Verify the hosted project separately. GitHub Database CI uses a disposable PostgreSQL database; it does not migrate the hosted Supabase project.
6. Confirm signup creates only the player role. Provision developer/admin roles through a trusted operator process; never expose role escalation to clients.
7. Keep service-role credentials out of browser code and rotate any credential that may have been exposed.

Suggested local validation from the repository root, with the Supabase CLI installed and local stack running:

```bash
supabase start
supabase db reset
supabase test db
```

Do not run destructive reset commands against a hosted production project.

## 6. Web application hosting

The web app uses Next.js standalone output (`web/next.config.ts`). The repository does not currently include a Dockerfile or Compose file. On Coolify, use a supported Node/Nixpacks build configuration or add and review a dedicated Dockerfile before selecting Docker deployment.

For a Node build:
- Root/build context: `web/`
- Node: 22
- Install: `npm install`
- Build: `npm run build`
- Start: `npm run start`
- Port: `3000`
- Health check: add an HTTP health endpoint before relying on automated health checks; none is defined specifically for this deployment yet.

Set all web environment variables in the host before starting the app. Configure the canonical public origin as `NEXT_PUBLIC_SITE_URL`, then add that exact origin and its `/auth/callback` URL to Supabase Auth redirect allowlists.

## 7. Release gates before production traffic

- [ ] Staging Supabase migrations applied and database tests pass.
- [ ] RLS verified as anon, player, developer, reviewer, admin and service role.
- [ ] Signup, email confirmation, login, logout and role provisioning tested.
- [ ] Web app deployed independently from GitHub Pages and uses the intended Supabase project.
- [ ] R2 quarantine/inspected buckets are private; token permissions are least-privilege.
- [ ] R2 CORS allows PUT only from the exact web origins and required headers.
- [ ] Quarantine lifecycle/retention policy is configured.
- [ ] ZIP worker is running persistently and processes a disposable valid and invalid ZIP.
- [ ] Malware-scanning gap is explicitly accepted or a scanner has been integrated.
- [ ] Preview Worker secrets, R2 binding, wildcard DNS, route and parent origins are correct.
- [ ] A preview loads only from the isolated origin; expired/revoked capabilities stop serving assets.
- [ ] Version review, publication and rollback are tested end-to-end.
- [ ] K1 → K2 → K3 → K4 player journey is tested against staging data.
- [ ] Backups, monitoring, alerting, incident response and secret rotation are documented.

## 8. Important interpretation of CI

- Web CI validates typecheck, lint and Next.js production build.
- Worker CI validates worker syntax and archive policy tests.
- Preview Runtime CI validates preview security and web build checks.
- Database CI applies migrations to a fresh PostgreSQL test database and runs pgTAP.
- GitHub Pages deploys the root static prototype only.

A green workflow is evidence for that workflow's checks only. It is not evidence that production secrets, Supabase, R2, DNS, Cloudflare Workers, Coolify or live user journeys are configured.
