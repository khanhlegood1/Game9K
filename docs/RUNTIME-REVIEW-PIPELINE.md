# GAME9K Game Runtime & Review Pipeline

**Status:** Engineering design; not yet implemented or connected to production services.
**Target:** Next MVP engineering milestone.

## 1. Objective

Convert a creator's HTML5 ZIP upload into an inspected, isolated preview and, only after approval, an immutable public build. A new version must never interrupt or overwrite the current live version before release approval.

## 2. Trust boundaries

1. Authenticated app origin: sessions, creator dashboard, reviewer UI and APIs.
2. Private quarantine bucket: raw ZIP uploads; never public or directly executable.
3. Processing worker: isolated ephemeral job runner; no user session cookies and no broad credentials exposed to game code.
4. Preview origin: isolated per-build preview, separate from the authenticated app origin.
5. Published content origin: immutable approved assets delivered read-only through CDN.
6. Database: authoritative version state, review decisions, hashes, audit events and live-version pointer.

Never render untrusted uploaded HTML on the authenticated application origin.

## 3. State machine

draft → upload_pending → uploaded → scanning → technical_review → content_review → learning_review → playtest → approved → live

Failure/remediation states: upload_failed, scan_rejected, changes_requested, review_rejected, archived.

All processing, review, approval and publication transitions are server-side only. A creator can create a draft, request an upload URL, upload bytes and request completion for a version they own. A creator cannot set scanning, review outcomes, approved, live, or the game's live-version pointer.

## 4. Upload protocol

1. Creator requests upload intent with game ID, filename, content type and expected byte size.
2. API authenticates the creator, verifies game ownership, enforces size/type policy and generates a random object key under a private quarantine prefix.
3. API creates an immutable version row in upload_pending and returns a short-lived presigned PUT URL for that exact object key.
4. Browser uploads directly to the private bucket.
5. Creator calls the completion endpoint with the version ID.
6. API performs server-side HEAD/stat and checks object key, actual byte size and expected metadata. Never trust the browser's success response.
7. API atomically marks the version uploaded and enqueues one idempotent scan job.
8. Retried completion returns the existing state/job result; it must not create a duplicate version or job.

Suggested initial limits for tuning: 100 MiB compressed ZIP, 5,000 entries, 500 MiB expanded total, maximum compression ratio 100:1 and maximum path length 240 bytes. Enforce limits during extraction, not only from archive metadata.

## 5. Archive inspection and extraction

The worker must:
- Download the object into an ephemeral, size-limited workspace and calculate SHA-256 of the original ZIP.
- Reject encrypted entries, symlinks, device nodes, sockets, unsupported compression methods and malformed archives.
- Normalize paths; reject absolute paths, drive prefixes, NUL bytes, traversal segments, duplicate normalized paths and case-collision paths.
- Reject any destination that resolves outside the extraction root.
- Enforce entry count, per-file size, total expanded size, compression ratio, nesting/path length and processing time limits while streaming.
- Extract into a fresh ephemeral directory with restrictive permissions and no execution privileges.
- Require a root-level index.html; nested-only entrypoints are rejected unless a future manifest policy explicitly allows them.
- Apply documented file-type and payload policies, run malware/content scanning and generate a deterministic manifest of relative path, byte size and SHA-256 for each accepted file.
- Never extract directly into a shared web root or public bucket.
- Delete ephemeral files according to retention policy while retaining hashes, scan verdicts and operational logs.

## 6. Preview isolation

- Use a separate registrable domain where feasible; do not share authenticated application cookies.
- Serve only inspected build output, read-only.
- Apply restrictive CSP, X-Content-Type-Options: nosniff, referrer policy and permissions policy.
- Start iframe sandboxing without allow-same-origin, top navigation, popups, downloads, forms or pointer lock. Add capabilities only after documented review.
- Use a narrow postMessage protocol. Validate exact origin, schema, payload size and allowed event names.
- Never expose Supabase tokens, cookies, R2 credentials, service keys or internal API endpoints to game code.
- Preview links are private, short-lived and audited.

## 7. Review gates

| Gate | Required checks | Decision owner |
|---|---|---|
| Technical | Archive safety, malware scan, entrypoint, load/runtime errors, browser compatibility, performance, external network requests | Technical reviewer |
| Content and safety | Rights, age suitability, privacy/data collection, ads/IAP, external links, chat/UGC, moderation and sensitive content | Safety/content reviewer |
| Learning quality | Measurable objectives, age-appropriate pedagogy, feedback, assessment alignment, accessibility and evidence for learning claims | Learning reviewer |
| Playtest | Representative player usability, bugs, difficulty and structured feedback | Assigned playtest cohort/reviewer |

Each decision stores reviewer ID, gate, outcome, reason, checklist version, evidence references and timestamp. Reviewers cannot review their own creator submission. A failed gate blocks release until a new version is submitted and reviewed.

## 8. Immutable publication and rollback

1. Release service verifies that the version belongs to the game and all mandatory review gates passed.
2. Verify manifest and object hashes match scanned artifacts.
3. Promote to a content-addressed immutable published key; never overwrite.
4. In one database transaction, record release and update games.live_version_id to the approved version.
5. CDN serves immutable assets. Do not mutate builds through cache invalidation.
6. Rollback only repoints live_version_id to a previously approved version and writes an audit event.
7. If promotion fails, the previous live pointer remains unchanged.

## 9. Job reliability and observability

- Queue messages contain version ID, object key and correlation ID only; no secrets.
- Jobs are idempotent by version ID and pipeline revision.
- Use bounded retries with exponential backoff for transient failures; unsafe archives are terminal failures.
- Dead-letter exhausted jobs for admin review.
- Structured logs include correlation ID, game ID, version ID, stage, duration and result; never log secrets or raw game content.
- Metrics: queue age, scan duration, rejection reasons, extraction bytes, preview boot success, reviewer turnaround, release failures and rollback count.
- Alert on worker failures, queue backlog, quarantine public access and live-pointer anomalies.

## 10. Security test corpus

Automated fixtures must include:
- Valid ZIP with root index.html.
- Missing root index.html and nested-only index.html.
- Parent traversal, absolute paths, Windows drive paths and backslash traversal.
- Symlink escape, duplicate normalized paths and case-collision paths.
- Encrypted ZIP, unsupported compression, corrupt/truncated archive.
- Too many entries, oversized file, oversized expanded total and high compression ratio.
- Deeply nested paths and overlong filenames.
- HTML with inline script, external trackers, popups, top navigation and parent-window access attempts.
- MIME mismatch and misleading file extensions.

Each fixture must assert deterministic accept/reject behavior and prove no file is written outside the ephemeral extraction root.

## 11. Proposed API contract

| Endpoint | Caller | Purpose |
|---|---|---|
| POST /api/creator/games/:gameId/versions | Creator | Create version and upload intent |
| POST /api/creator/versions/:versionId/complete | Creator | Verify object and enqueue scan |
| GET /api/creator/versions/:versionId | Owning creator | Read processing status and feedback |
| GET /api/admin/review-queue | Reviewer/Admin | List versions waiting for assigned gate |
| POST /api/admin/versions/:versionId/reviews | Reviewer | Submit immutable gate decision |
| POST /api/admin/versions/:versionId/release | Release operator | Publish fully approved version |
| POST /api/admin/games/:gameId/rollback | Admin/Release operator | Point live version to prior approved version |

All endpoints require schema validation, authorization, rate limits and audit logging. These paths are proposed; align them with the existing app route conventions before implementation.

## 12. Definition of done

- [ ] Creator can upload only for a game they own.
- [ ] Completion verifies R2 object existence and actual size.
- [ ] Duplicate completion is idempotent.
- [ ] Worker rejects unsafe archive fixtures and never writes outside its workspace.
- [ ] Worker records original ZIP SHA-256 and deterministic extracted manifest.
- [ ] Preview uses a separate origin, restrictive CSP and iframe sandbox.
- [ ] Reviewer decisions are role-gated, immutable and auditable.
- [ ] Publication requires all mandatory gates and matching hashes.
- [ ] New release leaves previous live version available until atomic pointer switch.
- [ ] Rollback restores a previous approved version without modifying build files.
- [ ] RLS/integration tests cover visitor, player, creator, reviewer, admin and worker/service role.
- [ ] Logs, metrics, retry policy and dead-letter handling are operational.

## 13. Explicitly out of scope

- Launchpad payment processing, custody, escrow, investment or securities.
- XP minting from unverified client events.
- Running creator code inside the authenticated application origin.
- Automatic publication based only on successful ZIP upload.
- Claiming production readiness before integration, adversarial testing and deployment.