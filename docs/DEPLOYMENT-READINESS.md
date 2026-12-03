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
| Game preview | Cloudflare Worker + R2 binding | Serve inspected builds on isolated workers.dev origin using signed path capabilities | Worker code exists; deployment, secrets and R2 binding not verified |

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
| `PREVIEW_WORKER_BASE_URL` | For preview | Exact HTTPS workers.dev origin printed by Wrangler after deployment; no path/query/fragment |
| `PREVIEW_SIGNING_SECRET` | For preview | At least 32 random bytes; must match preview Worker secret |

Only the Supabase URL, anon key and canonical site URL are public configuration. Every R2 credential, service-role key and preview signing secret must remain server-only. Do not add a `NEXT_PUBLIC_` prefix to secrets.

For local development, copy `apps/web/.env.example` to `apps/web/.env.local`. Compose deployment uses the Coolify environment, not a committed env file.

## 4. ZIP inspection worker environment

The `zip-worker` Compose service requires:

| Variable | Required | Purpose |
|---|---:|---|
| `SUPABASE_URL` | Yes | Same project URL |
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

Deploy from `runtime/preview-worker/` using Wrangler. The Worker uses a signed path token on its provider-issued `workers.dev` origin (`/p/<token>/...`). Keep `workers_dev = true`. This avoids custom preview domains, wildcard DNS, wildcard certificates and any Namecheap DNS changes.

Required Worker secrets:
- `PREVIEW_SIGNING_SECRET` — at least 32 random bytes; exactly the same secret configured in the API issuer.
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Required Worker variables:
- `PREVIEW_PARENT_ORIGINS` — comma-separated exact HTTPS origins allowed to frame preview content. Replace sample origins with actual production/staging origins.

Required Web/API server variable:
- `PREVIEW_WORKER_BASE_URL` — exact HTTPS workers.dev origin printed by `npx wrangler deploy`; no path, query or fragment. Do not guess this value before deployment.

Cloudflare resources:
1. Create a private inspected-build R2 bucket matching `bucket_name` in `wrangler.toml`.
2. Bind it to the Worker as `INSPECTED_BUILDS`. The preview Worker should not receive quarantine-bucket access.
3. Keep `workers_dev = true` and deploy with `npx wrangler deploy`; record the exact generated workers.dev origin.
4. Set `PREVIEW_WORKER_BASE_URL` in the API/Web server environment and the same signing secret in the Worker and issuer. `PREVIEW_PARENT_ORIGINS` in `wrangler.toml` must match the exact Web origins; the current Vercel project domains are `game9k-web-khanhlegood1.vercel.app`, `game9k-web-iota.vercel.app` and `game9k-web-git-main-khanhlegood1.vercel.app`.
5. Keep the inspected bucket private; do not enable its public development URL.
6. Run expiry, revocation and cross-origin iframe checks in [Isolated Preview Runtime](ISOLATED-PREVIEW-RUNTIME.md).

## 6. Supabase setup and migration order

The hosted Supabase project named `Game9K` (project ref `xbhedfzeltohaommispc`, Singapore) is explicitly designated by the owner as the Game9K staging database. Use this exact project for bounded, non-destructive staging verification; do not create another hosted Supabase project.

1. Develop schema changes locally and keep every committed schema change in a versioned migration under `supabase/migrations/`.
2. Run the database/pgTAP suite against a fresh local Supabase/PostgreSQL test database. GitHub Database CI uses a disposable PostgreSQL database; it does not migrate the hosted project.
3. Run local validation from the repository root, with Supabase CLI installed:
   ```bash
   supabase start
   supabase db reset
   supabase test db
   ```
4. Review migration SQL and security implications in a PR. Do not run destructive reset commands against the hosted project.
5. The designated staging project currently reports 29 migrations through `20261201170755_require_clean_malware_scan_for_release`; inspected public application tables have RLS enabled. Supabase advisor checks completed and currently report informational findings: 16 RLS-enabled tables without policies, 31 unindexed foreign keys and 37 unused indexes. Review each no-policy table to confirm it is intentionally inaccessible to API roles; prioritize missing FK indexes based on query patterns, and do not remove unused indexes without workload evidence. Recheck migration history, RLS and advisors after any approved migration.
6. Treat remote checks as verification of the configured database only. They do not prove Auth settings, frontend connectivity, R2, Worker, or end-to-end user flows.
7. Configure Auth email/password and the exact Site URL / allowed redirect URL for `/auth/callback` in the intended environment.
8. Confirm signup creates only the player role. Provision developer/admin roles through a trusted operator process; never expose role escalation to clients.
9. Keep service-role credentials out of browser code and rotate any credential that may have been exposed.

### Test environment boundary

The hosted `Game9K` staging project is shared persistent infrastructure, not a disposable database. Bounded, non-destructive smoke tests may use tagged disposable test accounts/records and must clean up only the records created by that test. Run destructive resets, role-matrix fixtures requiring privilege manipulation, malware/EICAR samples, scanner-unavailable tests, failure injection and destructive rollback/release-gate scenarios only in local Supabase/PostgreSQL or disposable CI resources. Never upload EICAR or intentionally unsafe archives to the hosted staging project.

## 7. Release gates before production traffic

- [ ] Local migration reset and complete database/pgTAP suite pass.
- [ ] RLS verified in local/CI as anon, player, developer, reviewer, admin and service role.
- [ ] Hosted Game9K migration history matches the reviewed migration set and Supabase advisors report no unresolved critical/warning findings.
- [ ] Signup, email confirmation, login, logout and role provisioning tested in the intended app environment.
- [ ] Web app deployed independently from GitHub Pages and uses the intended Supabase project.
- [ ] R2 quarantine/inspected buckets are private; token permissions are least-privilege.
- [ ] R2 CORS allows PUT only from exact web origins and required headers.
- [ ] Quarantine lifecycle/retention policy is configured.
- [ ] ZIP worker is running persistently and processes a disposable valid and invalid ZIP in local/staging infrastructure.
- [ ] ClamAV signatures are loaded; clean ZIP, EICAR detection and scanner-unavailable retry tests pass in local/CI only; port 3310 remains private.
- [ ] Database release gate rejects unscanned versions and permits only an explicit clean verdict.
- [ ] Preview Worker is deployed on its workers.dev origin; `PREVIEW_WORKER_BASE_URL` matches the exact deployed HTTPS origin.
- [ ] Worker/issuer signing secrets match; private inspected R2 binding and exact parent origins are configured.
- [ ] A preview loads only from the isolated origin; expired/revoked capabilities stop serving assets.
- [ ] Version review, publication and rollback are tested end-to-end using disposable test data.
- [ ] K1 → K2 → K3 → K4 player journey is tested against disposable test data.
- [ ] Backups, monitoring, alerting, incident response and secret rotation are documented.

## 8. CI interpretation

- Web CI validates typecheck, lint and Next.js production build.
- Worker CI validates worker syntax and archive policy tests.
- Docker CI builds both container images and validates Compose configuration; it does not deploy them.
- Preview Runtime CI validates preview security and web build checks.
- Database CI applies migrations to a fresh PostgreSQL test database and runs pgTAP.
- GitHub Pages deploys the root static prototype only.

A green workflow is evidence for that workflow's checks only. It is not evidence that production secrets, Supabase, R2, DNS, Cloudflare Workers, Coolify or live user journeys are configured.


## 9. Live deployment audit (2026-12-03)

This section records a read-only audit of the connected Vercel and Supabase resources after PRs #179 and #180 were merged. It is an observed snapshot, not a claim that the remaining external services have been provisioned.

### Vercel

- The connected Vercel team currently lists two matching projects: `game9k-starter-kit` and `game9k-web`. No `game9k-api` / `Game9K API` project was present in that listing at audit time.
- `game9k-web` is a Next.js project on Node.js 22. Its latest deployment was `READY`, but its deployment target was `null` (a Preview deployment), and the project reported `live: false`. The inspected deployment came from branch `perf/index-uncovered-foreign-keys`, not a Production deployment.
- Project-level SSO protection is enabled for all deployment domains except custom domains. Confirm tester access before sharing a preview URL with users who do not have the required Vercel team access.
- The Web project's configured environment-variable names were exactly: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Values were not decrypted or copied into this audit.
- The Web project is therefore missing the documented R2 and isolated-preview configuration at audit time: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_QUARANTINE`, `PREVIEW_WORKER_BASE_URL`, and `PREVIEW_SIGNING_SECRET`. Add them only after the corresponding Cloudflare resources and domain ownership are confirmed. Never add server secrets as `NEXT_PUBLIC_*`.
- The API README documents a separate Node.js Functions project and required cross-origin settings (`GAME9K_WEB_ORIGIN`, `PREVIEW_SIGNING_SECRET`, `PREVIEW_WORKER_BASE_URL`). That Vercel project and its environment have not yet been evidenced as created/configured. Do not route production traffic to the API scaffold until the project is provisioned and its CORS/session flow is tested.

### Supabase staging

- Project `xbhedfzeltohaommispc` is `ACTIVE_HEALTHY`, region `ap-southeast-1`, PostgreSQL 17.12.
- Staging still reports 29 applied migrations, ending at `20261201170755_require_clean_malware_scan_for_release`. The merged PR #179 privilege-hardening migration (`20261203000000`) and PR #180 FK-index migration (`20261203010000`) are not yet applied to the hosted project.
- The two migrations passed disposable PostgreSQL + pgTAP CI before merge. Review and apply them to staging as a deliberate rollout step, then re-check migration history and advisors. Do not use `db reset` or apply unrelated pending migrations as part of this step.
- The latest security advisor snapshot still reports 16 RLS-enabled tables without policies. The privilege hardening in PR #179 removes direct `PUBLIC`/`anon`/`authenticated` table access from the 14 server-managed tables and explicitly grants `service_role`; RLS-without-policy on these tables is intentional fail-closed behavior. Re-check after migration rollout to confirm the finding is understood rather than blindly adding client policies.
- The FK-index migration in PR #180 is additive and creates 31 indexes. Re-check the unindexed-FK advisor after rollout. Do not drop the 37 advisor-reported unused indexes until representative workload evidence exists.

### Next rollout sequence

1. Confirm and provision the separate `Game9K API` Vercel project with root `apps/api`, Node.js Functions (not Edge), then configure only the documented API variables and exact Web origin.
2. Provision Cloudflare R2 quarantine and inspected buckets with least-privilege tokens; configure Web and worker variables in their respective runtimes.
3. Deploy the preview Worker with the private inspected-bucket binding, `workers_dev = true`, exact parent origins and matching signing secret; then set the returned workers.dev origin as `PREVIEW_WORKER_BASE_URL` in the issuer.
4. Apply only the reviewed PR #179 and #180 migrations to the designated staging database; verify migration history, ACLs, FK coverage and advisor results.
5. Run bounded, non-destructive staging smoke tests for signup/login, upload completion, worker processing, preview authorization and release flow. Keep EICAR, malicious archives, privilege-matrix manipulation and destructive failure tests in disposable CI/local infrastructure.
6. Promote a verified `main` deployment to Production only after the Web/API origins, Auth redirect allowlist, CORS, R2, worker and isolated preview checks pass.


### Follow-up: API project provisioning (2026-12-03)

After the audit snapshot above, the separate Vercel API project was created:

- Project: `game9k-api` (Vercel project ID `prj_OZZAmc6fATEWuLNTuz0DVCS1h0cy`).
- Root directory: `apps/api`; framework: Node.js; Node version: `22.x`; Functions region: `sin1`.
- The API project has the public Supabase URL, Supabase publishable key and exact canonical Web origin configured for Preview, Production and Development.
- No deployment has been confirmed yet. The API project must not be treated as live.
- The server-only `SUPABASE_SERVICE_ROLE_KEY` could not be securely retrieved from the existing Web project's encrypted environment through the available integration, so it was not copied or replaced. The API project still needs this secret, plus `PREVIEW_SIGNING_SECRET` and the exact `PREVIEW_WORKER_BASE_URL` after the Worker has been deployed, before the full API/preview workflow can be deployed and tested.
- Do not substitute placeholder values or expose any of these secrets as public environment variables. Configure them only after the secret and separate preview-domain ownership are confirmed.


---

## 10. Current deployment audit — 2026-12-03 16:09 ICT

This addendum supersedes earlier deployment snapshots in this document where project names, deployment commits or runtime state differ. It records read-only observations; it does not imply that a production release or external resource provisioning occurred.

### Repository and CI

- Current `main` commit: `9cbe528c95e45c7c53886d0cd7574cb70799d0ec` (PR #194).
- No open pull requests were present at audit time.
- The push-triggered [Upload HTTP E2E run #47068758405](https://github.com/khanhlegood1/Game9K/actions/runs/47068758405) completed successfully on this exact `main` commit.
- PR #192, #193 and #194 are merged. Their checks cover Compose preview-worker configuration, iframe parent-origin configuration, and deterministic Supabase CLI setup respectively.
- The disposable upload-to-release acceptance suite is tracked as completed in [issue #167](https://github.com/khanhlegood1/Game9K/issues/167) and [UPLOAD-TO-RELEASE-E2E.md](UPLOAD-TO-RELEASE-E2E.md). This is CI evidence only, not hosted production verification.

### Vercel

The connected team projects were inspected without changing settings:

| Project | Project ID | Latest observed production deployment | Result |
|---|---|---|---|
| `game9k-web` | `prj_8fncClJ6OEZZWnOJaUf946jUTtnI` | `ff58101217000e74ce788875f6cfee5fde5328f7` (before PR #188) | READY, but stale relative to current `main` |
| `game9k-api` | `prj_OZZAmc6fATEWuLNTuz0DVCS1h0cy` | `ff58101217000e74ce788875f6cfee5fde5328f7` (before PR #188) | ERROR: Vercel Hobby 12-function limit |

- Both projects have a newer PR #192 preview deployment in READY state. These are preview deployments from `fix/compose-preview-worker-config`, not production deployments and not the current `main` commit.
- The API catch-all consolidation in PR #188 reduces the discovered API entrypoints to one, addressing the historical 12-function-limit cause in code. A fresh production deployment of current `main` has not been verified.
- Do not route production traffic to the API until a current-main deployment is READY and the runtime smoke tests pass.
- The Web/API server-only environment still requires operator-managed secrets and runtime configuration documented above. Do not insert placeholders or expose secrets in GitHub, browser bundles or chat.

### Cloudflare and storage

- The preview Worker source is in `runtime/preview-worker`; PR #185/#189/#192/#193 align the signed path-token flow, Arena URLs, Compose variable and parent-origin allowlist.
- Cloudflare Worker deployment, the private `game9k-inspected` R2 binding/bucket, production R2 credentials, Worker secrets and the actual account-specific `workers.dev` origin remain unverified.
- Consequently `PREVIEW_WORKER_BASE_URL` must remain unset until the Worker is deployed and its exact origin is copied from Wrangler output. Do not guess the hostname.
- No Cloudflare resources, R2 buckets, Vercel environment variables, hosted Supabase migrations or DNS records were changed during this audit.

### Next execution order

1. Provision the private inspected R2 bucket and deploy the preview Worker with the required binding and secrets; capture the exact `workers.dev` origin.
2. Configure matching server-only preview signing secrets and the exact Worker origin in the Web/API runtime environments.
3. Verify current-main Web and API deployments; run `/api/health`, authenticated upload and preview authorization smoke tests against disposable test records.
4. Run the hosted Game9K staging smoke tests only after environment configuration is verified; keep destructive, malware and failure-injection tests in disposable CI.
5. Promote to production only after the above gates pass and the existing production deployment target is explicitly confirmed.

