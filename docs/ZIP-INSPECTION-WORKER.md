# GAME9K ZIP inspection worker

## What this worker does

The Node.js 22 worker claims completed `uploaded` versions using a service-role-only database RPC, downloads the original object from the private quarantine bucket, inspects the ZIP without executing its contents, extracts into a fresh temporary directory, computes SHA-256 for every file and the original archive, and copies accepted files to a separate private inspected bucket.

A version becomes `preview_ready` only after all files have been extracted and copied successfully and a root-level `index.html` is present. Any inspection or copy failure moves the version to `quarantined` with a bounded reason in `scan_report`. The worker never publishes a game.

## Rejection policy and default limits

- Compressed archive: 100 MiB (also bounded by the upload endpoint).
- Total extracted content: 250 MiB.
- Entries: 5,000.
- Individual file: 50 MiB.
- Compression ratio: at most 100:1.
- Reject absolute paths, drive paths, backslashes, NUL/control characters, empty/dot/dot-dot path segments, duplicate paths after Unicode NFC + case-folding, encrypted entries, Unix symlinks, malformed sizes and missing root `index.html`.
- Extracted content is never executed. JS, WASM and other game assets are allowed; extension alone is not treated as malware evidence.

These are application limits, not a malware verdict. Malware scanning is disabled by default. When `MALWARE_SCAN_MODE=clamd`, the worker streams every extracted file to a private ClamAV daemon before any file is promoted to the inspected R2 bucket. A detected signature quarantines the build; scanner connection/time-out errors use the existing bounded retry policy. A build cannot become `preview_ready` until the configured scan returns clean.

## Optional ClamAV deployment

1. Enable the Compose profile and configure the worker: `docker compose --profile malware-scanning up -d`.
2. Set `MALWARE_SCAN_MODE=clamd`, `CLAMD_HOST=clamav`, `CLAMD_PORT=3310`, and a suitable `CLAMD_TIMEOUT_MS`.
3. Wait for the ClamAV signature database to initialize and confirm the daemon is healthy before routing uploads to the worker.
4. Keep port 3310 private on the Compose network. Do not publish it to the internet.
5. Monitor signature database freshness, scanner memory, scan latency and retry/quarantine rates.

The ClamAV service is opt-in because signature databases require significant memory and initial update time. With the default `MALWARE_SCAN_MODE=disabled`, the report continues to say `malware_scan: not_configured`; this must not be represented as a clean malware verdict. The EICAR test string is a harmless antivirus test fixture and should be used to validate the live scanner before enabling user uploads.

## Runtime setup

1. Create a second **private** R2 bucket for inspected builds. Do not expose the quarantine or inspected bucket publicly.
2. Give the worker's R2 token read access to the quarantine bucket and write access to the inspected bucket only.
3. Apply migrations in order, including `20261201030000_zip_inspection_worker.sql`.
4. Copy `worker/.env.example` to the worker runtime's secret configuration and set the Supabase URL/service-role key, R2 credentials, quarantine bucket and inspected bucket.
5. From `worker/`, install dependencies and run `npm test`.
6. Run one job with `npm start -- --once`, or run continuously with `npm start`.

The worker is designed as a separate process/container. Do not add the service-role key or R2 secret to browser-exposed variables. Do not run multiple copies unless the database migration has been applied; the claim RPC uses row locking with `SKIP LOCKED` to avoid duplicate claims.

## Operational notes

- Claimed jobs use expiring database leases, fenced state updates, bounded transient retries and a maximum attempt budget. Administrators can inspect stale leases and use the audited recovery controls in the Worker Operations dashboard.
- Partial inspected-bucket uploads are cleaned up by exact object keys. Cleanup failures are recorded for operator review; the dry-run-first orphan reconciliation command is documented in [R2 Orphan Reconciliation](R2-ORPHAN-RECONCILIATION.md).
- Apply an R2 lifecycle rule to quarantine objects and a separate retention policy to inspected objects.
- The worker verifies archive structure, entry limits, extracted sizes and hashes. It does not execute files, scan for malware, validate game behavior or approve learning/safety quality.
