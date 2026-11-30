# Cloudflare R2 upload operations

## Required configuration

Set these server-only variables in the deployment environment (not in browser-exposed `NEXT_PUBLIC_*` variables):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_QUARANTINE`
- Optional `R2_ENDPOINT` (defaults to `https://<account-id>.r2.cloudflarestorage.com`)

Create a private R2 bucket dedicated to quarantine. Use an R2 API token restricted to this bucket and the minimum object read/write permissions needed by the web service. Do not enable public bucket access or custom public domains for quarantine objects.

## Bucket CORS

Set the bucket CORS policy to allow `PUT` from the exact GAME9K web origin(s), with the `Content-Type` request header. Do not use `*` for allowed origins in production. Example policy (replace the origin):

```json
[
  {
    "AllowedOrigins": ["https://game9k.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 300
  }
]
```

For local development, add `http://localhost:3000` as a separate explicit origin.

## Request lifecycle

1. Authenticated developer submits filename and byte count to `POST /api/studio/games/:gameId/uploads`.
2. The route checks the current Supabase session, developer/admin role, game ownership and editable game status.
3. A service-role-only database function serializes version-number allocation per game, creates a random version ID and stores a `quarantine/<game-id>/<version-id>.zip` object key with a 15-minute expiry.
4. The server signs a short-lived SigV4 PUT URL. The browser receives only that exact object URL and must send `Content-Type: application/zip`.
5. The browser uploads directly to private R2; the application server does not proxy the ZIP bytes.
6. `POST /api/studio/versions/:versionId/complete` rechecks session, role and ownership, then performs a signed R2 HEAD. The actual content length must exactly match the declared size.
7. Only then is the version moved from `upload_pending` to `uploaded`. A mismatch is quarantined. The original object remains private.

## Operational requirements before enabling production traffic

- Apply migrations in order to a disposable Supabase project and execute `supabase test db`.
- Configure the bucket CORS policy and validate PUT + HEAD with a small test ZIP.
- Set an R2 lifecycle rule to delete abandoned quarantine uploads after a short retention window (for example, 7 days); retain evidence and approved artifacts separately.
- Add rate limiting and per-account upload quotas at the edge before opening creator onboarding broadly.
- Monitor upload-intent creation, R2 PUT failures, completion mismatches and expired intents. Never log signed URLs or secrets.
- Run an asynchronous archive inspection worker before preview or publication. This upload endpoint does not inspect archive contents or establish that a ZIP is safe.

## Explicit limitations

The current implementation creates immutable version records and verifies object size, but does not inspect ZIP entries, detect malware, extract files, generate a preview, or publish a build. The `uploaded` state means only that the expected bytes arrived in quarantine; it is not a security approval.
