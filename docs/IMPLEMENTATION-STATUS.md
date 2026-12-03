

## Operational follow-up (2026-12-03; supersedes stale deployment notes above)

- PR #185 is merged to `main` as `f9a22d6a171f7123e678a08e8944df1150de2bfa`. The preview authorization format is now a single signed path token on a provider-issued `workers.dev` origin. `workers_dev = true`; no custom preview DNS, wildcard certificate, or Namecheap DNS change is needed.
- Exact-head main CI passed after merge, including Web/API security checks, authenticated upload HTTP, Worker S3 integration, Docker/Compose validation and API typecheck.
- Supabase staging project `xbhedfzeltohaommispc` now has 31 registered migrations. PR #179 and #180 migrations were applied and verified: 14 server-managed tables have no direct API-role table grants while service_role retains access; all three protected sequences have service_role access; 31 FK indexes exist and no public FK remains unindexed. Sixteen RLS-enabled/no-policy advisor findings remain subject to fail-closed intent review.
- Vercel `game9k-api` exists with root `apps/api`, Node 22 Functions and `sin1`, but no successful deployment is confirmed. The latest Web production deployment is not confirmed to contain the current main commit.
- Cloudflare Worker deployment, private `game9k-inspected` R2 binding, Worker secrets, exact `PREVIEW_WORKER_BASE_URL`, matching signing secret and API service-role secret remain operational blockers. Do not invent placeholder values or claim these services are live.
- Next acceptance milestone: provision R2 + Worker securely, deploy from `runtime/preview-worker`, configure exact returned workers.dev origin and matching secrets, then verify Web/API deployment and bounded hosted staging Auth/upload/preview/release flows. Do not alter `blooddonation.space` DNS.
