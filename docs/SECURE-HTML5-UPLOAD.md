# GAME9K Secure HTML5 Upload Foundation

**Status:** Database and authorization foundation added; no R2 upload endpoint or worker is deployed yet.

## What this migration establishes

- Adds the `upload_pending` version state.
- Adds a unique upload-intent UUID, original filename, expected byte count, expiry, completion timestamp and structured scan report to `game_versions`.
- Enforces an expected upload size of 1–100 MiB and filename length of 1–255 characters when supplied.
- Adds a partial index for expiring pending uploads.
- Restricts game creation and draft/rejected metadata edits to accounts with the `developer` or `admin` role.
- Keeps `game_versions` client writes denied by RLS. A browser must never set scan, review or release state.

The role-check helper is SECURITY DEFINER with an empty search path and checks only the current authenticated user. It does not accept an arbitrary user ID, preventing callers from probing another account's roles.

## Developer access provisioning

New signups continue to receive only the `player` role. Developer access must be granted by a trusted operator after reviewing the creator; never expose role assignment through a browser action or public API.

For a reviewed account, run this statement in the Supabase SQL editor using the verified auth user UUID:

```sql
insert into public.user_roles (user_id, role, granted_by)
values ('<verified-auth-user-uuid>', 'developer', auth.uid())
on conflict (user_id, role) do nothing;
```

Only a trusted administrator should execute this operation. Do not add a client-side role escalation endpoint.

## Next upload-service contract

The next implementation must use a private Cloudflare R2 bucket and short-lived presigned PUT URLs. Required server-side sequence:

1. Authenticate the session and verify the caller owns the game and has developer/admin role.
2. Validate a ZIP filename and expected size (1–100 MiB); ignore any client-supplied owner or object key.
3. Generate a random, non-guessable object key under a private quarantine prefix.
4. Insert one `game_versions` row in `upload_pending` with its unique upload intent and expiry. Return a presigned URL scoped to that exact key and content length where supported.
5. On completion, perform R2 HEAD from the server and compare actual size to the recorded expected size. Make completion idempotent.
6. Transition the version to `uploaded` and enqueue a scan job using trusted credentials only.
7. Worker verifies ZIP structure, rejects traversal, symlinks, encrypted entries, duplicate normalized paths, ZIP bombs and unsupported formats; requires root `index.html`; hashes the original archive and every extracted file.
8. Publish no content until technical, safety and learning-quality review gates pass.

## Environment variables (server only)

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_QUARANTINE`
- `R2_ENDPOINT` (normally `https://<account-id>.r2.cloudflarestorage.com`)
- `R2_PUBLIC_PREVIEW_BASE_URL` (only after a separate preview origin is configured)

Never prefix these values with `NEXT_PUBLIC_`. Keep raw uploads private; do not serve quarantine objects from the public catalogue.

## Current limitations

- This change does not create a bucket, configure credentials, sign URLs, inspect ZIPs, scan malware, create previews or publish builds.
- The SQL migration has not been applied to a Supabase project in this repository workflow.
- Apply migrations in a disposable local Supabase environment first, then run the pgTAP and role-based integration suites before production.
