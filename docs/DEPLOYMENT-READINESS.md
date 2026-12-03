

## 10. Follow-up audit after PR #185 (2026-12-03)

This section supersedes earlier statements in this document where the same items are now more current.

### Repository and preview architecture
- PR #185 is merged to `main` as commit `f9a22d6a171f7123e678a08e8944df1150de2bfa`. Preview capabilities now use one HMAC-signed path segment (`/p/<token>/...`) on the provider-issued `workers.dev` hostname.
- The Worker is configured with `workers_dev = true`. No custom preview hostname, wildcard DNS record, wildcard certificate, or Namecheap DNS change is required. Do not create or alter DNS records for `blooddonation.space` for this preview design.
- Exact-head GitHub Actions checks passed after merge: security tests, Web CI, API security contracts, authenticated upload HTTP tests, Worker S3 integration, Compose validation, validation, Docker image builds, and API typecheck.
- The Worker has **not** been deployed. The private `game9k-inspected` R2 bucket/binding and Worker secrets are not verified. The actual workers.dev origin must be copied from Wrangler output after deployment; never guess it.

### Supabase staging rollout
- The owner-designated project is `xbhedfzeltohaommispc`. The PR #179 server-managed table grants migration and PR #180 foreign-key index migration were applied and verified on this staging project.
- Latest verification: 31 migrations registered; the 14 protected server-managed tables have no direct PUBLIC/anon/authenticated table grants and retain service_role access; all three protected sequences have the expected service_role access; all 31 FK indexes are present and no public FK remains unindexed.
- The 16 RLS-enabled/no-policy advisor findings remain fail-closed findings requiring table-by-table interpretation; do not add broad client policies just to silence the advisor. The unused-index snapshot is not sufficient evidence to drop indexes.
- This database verification does not prove Supabase Auth, application connectivity, R2, Worker, or end-to-end hosted journeys.

### Vercel operational state
- The separate `game9k-api` project exists with root `apps/api`, Node.js 22 Functions and Singapore region `sin1`.
- The API project has no confirmed deployment. The required service-role secret and preview signing/Worker origin configuration are not complete.
- The Web production deployment has not been verified at the latest `main` commit. Do not claim the latest merged code is live or promote traffic until a successful Production deployment is inspected.

### Remaining ordered actions
1. Provision the private R2 buckets and least-privilege credentials for quarantine and inspected builds.
2. Deploy `runtime/preview-worker` with the inspected bucket binding and required secrets; record the exact Wrangler workers.dev origin.
3. Configure matching preview signing secrets and `PREVIEW_WORKER_BASE_URL` in the server runtimes, plus exact allowed parent origins.
4. Securely provision the missing service-role secret without exposing or copying it through logs.
5. Deploy Web and API from the intended `main` commit, inspect build/runtime health, then run bounded staging Auth/upload/preview/review/release smoke tests.
6. Only after those gates pass, consider production promotion. Keep `blooddonation.space` DNS unchanged.
