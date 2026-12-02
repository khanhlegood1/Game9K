# ClamAV malware-scanning operations

## Production policy

Malware scanning is mandatory in production. The ZIP worker defaults to `MALWARE_SCAN_MODE=clamd` when `NODE_ENV=production` and refuses to start if production explicitly sets scanning to `disabled`. Development and test environments may use `disabled`; those builds record `malware_scan: "not_configured"` and the database will reject transitions into review, approval, or publication.

The database independently enforces this policy on every insert/update to `game_versions`: a version entering `in_review`, `approved`, or `published` must have `scan_report.malware_scan = "clean"`. This protects against bypassing the web application or worker configuration.

## Compose deployment

The default Compose stack starts ClamAV alongside the ZIP worker. Configure the required production environment variables for the web app, ZIP worker, Supabase and both private R2 buckets. The worker settings are:

- `MALWARE_SCAN_MODE=clamd` (default in Compose)
- `CLAMD_HOST=clamav` (the Compose service name)
- `CLAMD_PORT=3310`
- `CLAMD_TIMEOUT_MS=120000` (valid range: 1,000–600,000 ms)

Start the stack from the repository root:

```bash
docker compose up -d --build
```

The Compose service exposes port 3310 only to the internal Compose network. Do not add a host port mapping, public proxy, or internet-facing route for clamd. Keep the persistent `clamav-signatures` volume so signature updates survive container replacement.

The Compose file currently uses the upstream `clamav/clamav:stable` image tag. Before a production rollout, pin a reviewed image digest and define a controlled update process. Ensure the host has sufficient memory and disk for the daemon and its signature database. The worker retries transient scanner transport errors and does not promote files until a clean verdict is received.

## Non-production verification

The hosted Supabase project `Game9K` is the single configured remote database. It is not a staging database and must not be used for destructive tests, EICAR samples, scanner-failure injection, or test release/rollback transitions. Do not create or repurpose another hosted Supabase project for this workflow.

Run destructive and malware acceptance tests against a fresh local Supabase/PostgreSQL database and local/CI worker + ClamAV services. Use disposable test fixtures and isolated temporary storage. If a separate non-production R2 test bucket is available, it may be used only with test credentials and test data; never point these tests at the production quarantine or inspected buckets.

Required checks:

1. **Signature readiness:** inspect ClamAV daemon logs and verify the signature database has downloaded and loaded successfully. Record the signature version/date in test evidence.
2. **Known-clean build:** process a small valid HTML5 ZIP with a root `index.html`. Confirm the worker records `malware_scan: "clean"` before promoting inspected assets in the disposable test environment.
3. **EICAR detection:** create a separate test ZIP containing a valid root `index.html` plus the standard EICAR antivirus test string in a text file. Confirm the worker records an infected verdict and quarantines the build without promoting inspected assets. Run this only against local/CI infrastructure and disposable storage.
4. **Scanner-unavailable behavior:** in the disposable test environment, temporarily make the daemon unreachable and process a test build. Confirm the worker schedules a bounded transient retry and does not promote the build without a clean verdict. Restore the daemon and verify the retry can complete.
5. **Database release gate:** in local PostgreSQL/CI, attempt to move a test version with `malware_scan: "not_configured"` into review. Confirm the database rejects the transition with `malware_scan_clean_verdict_required`. Confirm a clean-scanned fixture can proceed through the required review states using the pgTAP suite or equivalent disposable integration test.
6. **Network boundary:** verify port 3310 is not published on the host and cannot be reached from outside the private Compose network.

Do not use the EICAR test string in production, a public game, a customer upload, a hosted Game9K Supabase project, or a real game release. Remove test records and temporary objects using the disposable environment's normal cleanup procedure.

A deployed non-production worker may additionally be used to verify daemon startup and signature freshness, but that does not authorize pointing it at the hosted Game9K database or production R2 buckets. If no such environment exists, record deployed acceptance as pending rather than treating local tests as proof of production readiness.

## Failure handling

- **Connection refused / timeout:** check the Compose service name, internal network, daemon startup and signature initialization. The worker treats scanner transport failures as transient and applies its bounded retry policy.
- **Infected verdict:** the build must remain quarantined. Review the version and scan report through the authorized admin workflow; do not manually promote it.
- **Missing or stale signatures:** pause acceptance of untrusted uploads until the daemon has a current database. A healthy process heartbeat is not evidence of signature freshness.
- **Database release-gate rejection:** verify that the worker persisted an explicit `clean` verdict from ClamAV. Never manually edit the scan report to bypass the gate.
- **Cleanup errors:** investigate recorded R2 cleanup diagnostics before retrying or replaying the build. Do not perform broad bucket or prefix deletion.

## Operational limitations

- Development may run without ClamAV, but those builds cannot enter review or be published.
- The worker scans extracted manifest files, not the original ZIP container as one opaque file.
- The worker heartbeat and Docker healthcheck measure process/event-loop liveness; they do not prove ClamAV signature freshness or successful scanning.
- A successful local/CI EICAR test proves the test path only. Do not claim deployed malware scanning is operational until daemon signature readiness and the required acceptance checks have been verified in the intended deployed environment.
