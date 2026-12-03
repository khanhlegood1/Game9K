# GAME9K — implementation status

This document describes code present in the repository. It does not certify that external Supabase, Cloudflare or production hosting resources are provisioned.

## Implemented in the repository

### Web application and identity
- Next.js 16 App Router, React 19 and TypeScript application.
- Supabase browser/SSR clients, email/password signup and login, PKCE callback, and server-side admin client usage.
- Role-gated developer Studio and admin surfaces; new signups receive the baseline player role.
- Next.js standalone output, Docker image, `/api/health` endpoint and Coolify-oriented Compose service.

### Game creation and release
- Game draft and metadata flows.
- Private R2 presigned ZIP upload and completion verification.
- Node.js archive-inspection worker with archive structure/path/size/entry checks, extraction manifest and per-file integrity metadata.
- Worker Docker image and persistent Compose service.
- Isolated Cloudflare preview Worker reading the private inspected-build bucket.
- Version review, publish and pointer-based rollback routes and UI.

Production worker configuration now requires ClamAV (`clamd`) and fails closed if production explicitly disables it. Development/test can run with scanning disabled, but those builds receive `malware_scan: "not_configured"` and cannot enter review, approval or publication.

### PLAY, LEARN and community
- Public game discovery/detail/play routes and server-validated play-session APIs.
- Playtest Arena with A/B sessions, votes and leaderboard surfaces.
- Learning paths, enrollment and validated step-completion foundations.
- K1 KNOW knowledge framework and admin management.
- K2 Kinship learning circles and team challenges.
- K3 KREATE creator project showcase and structured feedback.
- Loyalty dashboard and server-side XP/quest foundations.
- K4 Launchpad programs, version-bound milestones, evidence submission and admin review. No financial transaction or payout flow is implemented.

### Database and automated validation
- Ordered Supabase SQL migrations through K4.
- pgTAP database suites, including Launchpad authorization and end-to-end workflow coverage.
- GitHub Actions workflows for web, ZIP worker, preview runtime, database migrations/tests, Docker image builds and the root static Pages site.
- PostgreSQL-backed worker integration using disposable PostgreSQL 15, MinIO and ClamAV in Docker CI (PR #166).
- Integrated disposable upload-to-release acceptance scenario: authenticated Supabase HTTP sessions → upload/completion → PostgreSQL + MinIO + ZIP worker/ClamAV → preview authorization → three review gates → publish → rollback. Tracking issue [#167](https://github.com/khanhlegood1/Game9K/issues/167) is completed; evidence and boundaries are recorded in [Upload-to-Release E2E Plan](UPLOAD-TO-RELEASE-E2E.md).

## Not yet verified or not implemented
- The designated staging Supabase project `Game9K` (`xbhedfzeltohaommispc`, Singapore) is active and has 29 migrations applied through `20261201170755_require_clean_malware_scan_for_release`. Read-only inspection found RLS enabled on inspected public application tables. The Supabase advisor checks completed but currently report informational findings: 16 RLS-enabled tables without policies, 31 unindexed foreign keys and 37 unused indexes. These require table-by-table intent review; do not assume every no-policy table is exposed, and do not drop unused indexes without workload evidence. Auth configuration, frontend/worker credentials and live app connectivity are not yet verified.
- No production R2 buckets, credentials, CORS policy, lifecycle policy or scoped access tokens have been verified.
- The Cloudflare preview Worker still needs production bindings, secrets, DNS and routes.
- ClamAV is wired into the default Compose stack and is mandatory for production worker startup; daemon signature readiness and deployed staging EICAR/clean/unavailable-scanner acceptance tests have not yet been performed, so operational scanning is not certified.
- Login/signup, role provisioning, uploads, ClamAV scanning, previews, review/publish/rollback, game playback and K1–K4 journeys have not been end-to-end tested against the designated hosted staging environment.
- The root GitHub Pages workflow deploys the static `index.html` prototype, not the Next.js application.
- Coolify/Docker deployment definitions are present but have not been deployed or verified on a live host.
- Launchpad payments, custody, investments, token rewards, escrow, refunds and profit-sharing are intentionally out of scope.

## Validation evidence
Use GitHub Actions run history as the source of truth for each commit. Database CI applies migrations to a fresh PostgreSQL test database and runs pgTAP; this is not equivalent to applying migrations to the hosted Supabase project. Docker CI builds images but does not deploy them. PR #166 passed the exact-head Docker CI PostgreSQL migration bootstrap, MinIO + ClamAV worker pipeline, ZIP worker tests, Compose validation and both image builds. Vercel's separate status was rate-limited and is not counted as a code test. A successful Pages workflow validates only the static prototype.

The next acceptance milestone is the remaining deployment and user-journey verification in [issue #1](https://github.com/khanhlegood1/Game9K/issues/1), with operational gates in [Deployment Readiness](DEPLOYMENT-READINESS.md). The completed disposable upload-to-release test is a prerequisite, not a substitute for hosted staging verification. The owner-designated hosted Supabase project may be used for bounded, non-destructive staging smoke tests with clearly tagged disposable records; destructive resets, EICAR/malware samples, failure injection and release-gate abuse tests remain confined to local/disposable CI resources. Production R2 must not be used for destructive tests.

Before production release, run the checks and manual acceptance scenarios in [Deployment Readiness](DEPLOYMENT-READINESS.md) and [Acceptance Checklist](ACCEPTANCE-CHECKLIST.md).
