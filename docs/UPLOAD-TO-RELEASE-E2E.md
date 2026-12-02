# GAME9K — disposable upload-to-release E2E plan

**Tracking issue:** [#167](https://github.com/khanhlegood1/Game9K/issues/167)  
**Status:** Phases A–D are implemented and the integrated upload → worker/ClamAV → preview → review → publish → rollback scenario passed CI in PR #171 (run `46970915256`). This branch adds the final anonymous/player completion-denial assertions and aligns this plan with the tested boundary.  
**Safety boundary:** Disposable local/CI services only. Never use the hosted `Game9K` Supabase project, production R2, production Vercel, or production Cloudflare resources.

## 1. Existing integration evidence

| Boundary | Existing evidence | Still not proven |
|---|---|---|
| Database | Fresh PostgreSQL migrations + pgTAP suites; same disposable Auth/PostgREST/PostgreSQL instance is exercised through real HTTP routes | Hosted production database verification; explicitly excluded |
| Upload/release routes | Real HTTP upload, completion, submission, review decisions, publish and rollback using shared test game/version identities | Production deployment verification; none is claimed |
| Worker | Real upload HTTP route → PostgreSQL → MinIO → ZIP worker + ClamAV; clean, missing-index, traversal and EICAR fixtures | Production worker deployment verification |
| Preview Worker | API-issued developer/reviewer preview capabilities exercised through the actual Worker handler with a disposable MinIO-backed R2 binding adapter | Cloudflare production deployment/binding verification |
| Release | Three distinct reviewer identities, creator self-review denial, incomplete-gate publish denial, two-version publish/rollback, audit events and immutable inspected-object hashes | Production deployment verification; none is claimed |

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

### Phase A — identity and upload authorization (merged)
- The harness creates disposable owner, non-owner developer, player and three reviewer identities through local Supabase Auth and signs in through the password-grant endpoint.
- Real HTTP upload-intent and completion handlers enforce ownership and roles.
- Anonymous, player, non-owner developer and reviewer attempts are denied for upload intent and completion; the authorization-matrix follow-up adds explicit anonymous/player completion checks.
- Unsafe filenames, same-origin constraints and upload-size/content-type validation are exercised.
- MinIO uses private disposable buckets and generated credentials; loopback HTTP is permitted only when explicitly enabled outside production.

### Phase B — upload completion and worker pipeline (merged)
- A deterministic ZIP is uploaded using the scoped MinIO presigned URL; duplicate completion is idempotent.
- The actual worker processes PostgreSQL state and MinIO objects and invokes ClamAV.
- Clean ZIPs reach `preview_ready`; the harness checks SHA-256, manifest and inspected object paths.
- Missing-root-index, traversal and EICAR fixtures remain quarantined and create no inspected preview objects.

### Phase C — preview authorization (merged)
- Authenticated developer and reviewer routes issue scoped preview capabilities for inspected builds.
- The Preview Worker handler serves inspected content and enforces CSP, nosniff and no-store headers.
- Malformed and expired capabilities fail closed; this exercises the Worker handler with a local MinIO-backed adapter, not a deployed Cloudflare Worker.

### Phase D — review, publish and rollback (merged)
- The same uploaded and inspected version is submitted through the real HTTP route.
- Technical, safety and learning-quality decisions are recorded through authenticated HTTP handlers using three distinct reviewer identities.
- Creator self-review is denied; publication before all three approvals is denied.
- Two approved immutable versions are published in sequence; the live pointer changes atomically.
- Rollback restores the prior approved version; inspected-object hashes remain unchanged.
- The harness verifies review-decision rows and release audit events.

## 4. CI implementation sequence

1. Reuse the current PostgreSQL migration bootstrap and pgTAP setup from Database/Docker CI.
2. Start the local Supabase Auth + PostgREST services with pinned CLI/container versions; do not emulate authenticated requests with a hand-written JWT.
3. Add a dedicated workflow job with explicit service health checks and a bounded timeout.
4. Reuse the worker integration fixture builders and existing route/preview/release contract suites; avoid duplicating test-only business logic.
5. Add one orchestration test that passes the same game/version/object IDs across each boundary.
6. Capture stage-level artifacts/log summaries without tokens, secrets, ZIP contents or personal data.
7. Run the test on pull requests touching `apps/web/**`, `apps/api/**`, `worker/**`, `runtime/preview-worker/**`, `supabase/**` or the workflow itself.

## 5. Completion criteria

- [x] Actual local Auth sessions are used for upload and review HTTP requests.
- [x] Anonymous, player, reviewer and non-owner upload/completion authorization is exercised.
- [x] Duplicate completion produces one effective finalization.
- [x] Valid upload reaches `preview_ready` through actual route + worker + PostgreSQL + MinIO + ClamAV.
- [x] Unsafe and malware fixtures fail closed and never reach inspected preview storage.
- [x] Developer/reviewer preview capabilities are exercised; malformed and expired tokens fail closed.
- [x] Three distinct review gates are required before publication.
- [x] Creator self-review and incomplete-gate publication are rejected.
- [x] Publish and rollback update the live pointer and preserve inspected-object hashes and audit state.
- [x] All services and test data are disposable and cleaned up after success or failure.
- [x] CI output states the tested boundary and does not imply production deployment verification.

## 6. Explicit exclusions

- No hosted Supabase migration or destructive test.
- No production R2 bucket, credentials, DNS, Cloudflare route or Vercel deployment.
- No Launchpad payment, custody, investment, escrow or payout work.
- No XP minting from unverified client events.
