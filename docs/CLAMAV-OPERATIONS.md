# ClamAV malware-scanning operations

## Scope and default behavior

The ZIP worker can scan every extracted file in a build through the ClamAV daemon using the INSTREAM protocol. Malware scanning is **disabled by default**: `MALWARE_SCAN_MODE=disabled` records `malware_scan: "not_configured"`. ZIP structure checks and malware detection are separate controls.

This runbook describes how to enable and verify the optional Compose deployment. A successful CI run or a running container does not prove that signatures are current or that the scanner detects malware.

## Enable the scanner

1. Configure the required production or staging environment variables for the web app, ZIP worker, Supabase and both private R2 buckets.
2. Set the worker variables:
   - `MALWARE_SCAN_MODE=clamd`
   - `CLAMD_HOST=clamav` (the Compose service name)
   - `CLAMD_PORT=3310`
   - `CLAMD_TIMEOUT_MS=120000` (valid range: 1,000–600,000 ms)
3. Start the optional profile from the repository root:

   ```bash
   docker compose --profile malware-scanning up -d --build
   ```

4. Confirm both `clamav` and `zip-worker` are running. Inspect daemon logs and wait for the initial signature database update to finish before accepting uploads.
5. Confirm the worker logs do not contain scanner connection, timeout or protocol errors.

The Compose service exposes port 3310 only to the internal Compose network. Do not add a host port mapping, public proxy, or internet-facing route for clamd. Keep the persistent `clamav-signatures` volume so signature updates survive container replacement.

The Compose file currently uses the upstream `clamav/clamav:stable` image tag. Before a production rollout, pin a reviewed image digest and define a controlled update process. Ensure the host has sufficient memory and disk for the daemon and its signature database.

## Required staging verification

Run these checks in a non-production environment with isolated staging buckets and a staging Supabase project:

1. **Signature readiness:** inspect ClamAV daemon logs and verify the signature database has downloaded and loaded successfully. Record the signature version/date in the deployment evidence.
2. **Known-clean build:** upload a small valid HTML5 ZIP. Confirm the worker completes inspection, records `malware_scan: "clean"`, and only then promotes inspected assets.
3. **EICAR detection test:** create a separate test ZIP containing a valid root `index.html` plus the standard EICAR antivirus test string in a text file. Upload it through the normal staging upload flow. Confirm the worker records an infected verdict and quarantines the build without promoting any inspected assets.
4. **Scanner-unavailable behavior:** in staging only, temporarily make the daemon unreachable and upload a test build. Confirm the worker schedules a bounded transient retry and does not promote the build without a clean verdict. Restore the daemon and verify the retry can complete.
5. **Dashboard verification:** open the admin-only `/admin/worker-ops` page. Confirm the version shows `clean`, `infected`, or the appropriate pending/unknown state. `not_configured` must never be interpreted as a clean result.
6. **Network boundary:** verify port 3310 is not published on the host and cannot be reached from outside the private Compose network.

Do not use the EICAR test string in production, a public game, a customer upload, or a real game release. Use it only in a controlled staging test and remove the test record/build afterward using the normal retention procedure.

## Failure handling

- **Connection refused / timeout:** check the Compose service name, internal network, daemon startup and signature initialization. The worker treats scanner transport failures as transient and applies its bounded retry policy.
- **Infected verdict:** the build must remain quarantined. Review the version and scan report through the authorized admin workflow; do not manually promote it.
- **Missing or stale signatures:** pause acceptance of untrusted uploads until the daemon has a current database. A healthy process heartbeat is not evidence of signature freshness.
- **Cleanup errors:** investigate the recorded R2 cleanup diagnostics before retrying or replaying the build. Do not perform broad bucket or prefix deletion.

## Operational limitations

- ClamAV mode is opt-in and the default remains disabled.
- The worker scans extracted manifest files, not the original ZIP container as one opaque file.
- The worker heartbeat and Docker healthcheck measure process/event-loop liveness; they do not prove ClamAV signature freshness or successful scanning.
- The admin dashboard reports stored verdicts for the versions it loads; it is not a live ClamAV daemon health probe.
- A staging EICAR test is required before claiming malware scanning is operational in a deployed environment.
