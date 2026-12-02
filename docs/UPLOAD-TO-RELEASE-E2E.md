# GAME9K — disposable upload-to-release E2E plan

**Tracking issue:** [#167](https://github.com/khanhlegood1/Game9K/issues/167)  
**Status:** Phases A–D are merged and pass disposable CI. The integrated acceptance scenario covers authenticated upload → ZIP worker/ClamAV → preview → three review gates → publish → rollback using disposable services. Cloudflare production deployment is intentionally out of scope.  
**Safety boundary:** Disposable local/CI services only. Never use the hosted `Game9K` Supabase project, production R2, production Vercel, or production Cloudflare resources.

## 1. Existing integration evidence

| Boundary | Existing evidence | Still not proven |
|---|---|---|
| Database | Fresh PostgreSQL migrations + pgTAP; actual Auth/PostgREST identities and release state in the integrated HTTP scenario | Hosted database/deployment verification |
| Upload/release routes | Real HTTP upload/completion, worker-driven state transition, API-issued preview and review/publish/rollback routes in one disposable scenario | Cloudflare production deployment/binding verification only |
| Worker | Real upload HTTP route → PostgreSQL → MinIO → actual worker + ClamAV; clean, missing-index, traversal and EICAR fixtures | Hosted worker deployment verification |
| Preview Worker | API-issued preview token exercised through the actual Worker handler with a disposable MinIO-backed R2 binding adapter | Cloudflare deployment/binding verification; no production Worker is invoked |
| Release | Three distinct reviewer identities, self-review denial, incomplete-gate publish denial, two-version publish/rollback and immutable object hash checks | Production deployment verification; none is claimed |

A green test at one boundary must not be described as evidence for another boundary.

## 2. Proposed disposable topology

```text
Test runner
  ├── Supabase local stack (Auth + PostgREST + PostgreSQL)
  │     └── repository migrations + pgTAP
  ├── Next.js / API HTTP process
  ├── MinIO (private quarantine + inspected buckets)
  ├── ZIP inspection worker
  ├── ClamAV daemon
  └── Preview Worker test harness (R2 binding adapter)
```

All services use generated test credentials and ephemeral volumes. CI cleanup must run with `if: always()`; no external endpoint may be accepted for storage or database tests.

## 3. Execution phases

### Phase A — identity and upload authorization (merged; CI green)
- `apps/web/scripts/upload-http-e2e.mjs` creates disposable Auth users, grants test roles, seeds a draft game, signs in through the real password-grant endpoint and calls the Next.js upload route over HTTP.
- The harness asserts anonymous, player and non-owner developer denials, rejects an unsafe filename, obtains a presigned MinIO URL, uploads a valid ZIP, completes twice and checks the persisted PostgreSQL state.
- `.github/workflows/upload-http-e2e.yml` starts a local Supabase stack and private MinIO buckets; all data is test-only and cleanup is explicit.
- `R2_ALLOW_LOCAL_HTTP=true` permits HTTP only for loopback hosts and only when `NODE_ENV` is not `production`; production endpoints remain HTTPS-only.
- CI has not yet reported a pass for this branch. The harness is not yet evidence of worker, preview or release-gate E2E.
- Create disposable developer A, developer B, player and reviewer identities through the local Auth service.
- Obtain real session tokens; call the upload-intent HTTP route.
- Assert only developer A can create an upload for a game owned by A.
- Assert anonymous, player, reviewer and developer B receive the expected denial without creating rows or objects.
- Assert same-origin/CSRF and content-type/size constraints.

### Phase B — upload completion and worker pipeline (merged; CI green)
- PUT a deterministic ZIP fixture to MinIO using the returned scoped upload URL.
- Call the completion HTTP route twice; assert idempotent finalization and one logical inspection job.
- Run the real worker against PostgreSQL, MinIO and ClamAV.
- Verify clean ZIP → `preview_ready`, original SHA-256, deterministic manifest and exact inspected-object hashes.
- Verify missing-root-index, traversal and EICAR fixtures fail closed, remain quarantined and create no preview objects.
- Verify scanner unavailable/timeout never falls back to a clean verdict.

### Phase C — preview authorization (merged; CI green)
- Obtain a preview URL through the authenticated API for a `preview_ready` version.
- Exercise the Preview Worker with the same scoped token.
- Assert expired, malformed and correctly signed wrong-version capabilities fail closed; non-owner developers and players cannot obtain owner preview capabilities.
- Assert response headers enforce the configured CSP, nosniff and no credential leakage.
- The handler reads only through the inspected-build binding adapter; quarantine storage is not exposed to the preview handler.\n- The adapter is backed by disposable MinIO and is not a Cloudflare production binding.

### Phase D — review, publish and rollback (merged; CI green)
- Submit the inspected version for review.
- Exercise technical, content/safety and learning-quality decisions with distinct authorized reviewers.
- Assert creator self-review and incomplete-gate publication are rejected.
- After all mandatory gates pass, publish and verify the live pointer changes atomically.
- Publish a second approved version, then rollback; verify the pointer returns to the prior approved version and object hashes remain unchanged.
- Verify audit rows identify actor, gate, decision, reason and timestamp.

## 4. CI execution

1. Reuse the current PostgreSQL migration bootstrap and pgTAP setup from Database/Docker CI.
2. Start the local Supabase Auth + PostgREST services with pinned CLI/container versions; do not emulate authenticated requests with a hand-written JWT.
3. Add a dedicated workflow job with explicit service health checks and a bounded timeout.
4. Reuse the worker integration fixture builders and existing route/preview/release contract suites; avoid duplicating test-only business logic.
5. Add one orchestration test that passes the same game/version/object IDs across each boundary.
6. Capture stage-level artifacts/log summaries without tokens, secrets, ZIP contents or personal data.
7. Run the test on pull requests touching `apps/web/**`, `apps/api/**`, `worker/**`, `runtime/preview-worker/**`, `supabase/**` or the workflow itself.

## 5. Completion criteria

- [x] Actual local Auth session used for upload and review HTTP requests.
- [x] Ownership/RBAC denial assertions leave no database or storage side effects.
- [x] Duplicate completion produces one effective finalization/job (scan attempt count remains one).
- [x] Valid upload reaches `preview_ready` through actual route + worker + PostgreSQL + MinIO + ClamAV.
- [x] Unsafe and malware fixtures fail closed and never reach inspected preview storage.
- [x] Preview authorization is exercised end-to-end with short expiry, wrong-version, malformed and unauthorized-request checks.
- [x] Three distinct review gates are required before publication, using distinct reviewer identities.
- [x] Publish and rollback preserve immutable object hashes and audit state; audit rows retain actor, gate, decision, evidence and timestamp.
- [x] All services and test data are disposable and cleaned up after success or failure.
- [x] CI output clearly states the tested boundary and does not imply production deployment verification.

## 6. Explicit exclusions

- No hosted Supabase migration or destructive test.
- No production R2 bucket, credentials, DNS, Cloudflare route or Vercel deployment.
- No Launchpad payment, custody, investment, escrow or payout work.
- No XP minting from unverified client events.
