# R2 inspected-object orphan reconciliation

This is a narrowly scoped cleanup for partial HTML5 build objects left behind when ZIP promotion fails and immediate R2 cleanup cannot confirm deletion.

## Safety model

- The command lists only the configured **inspected-build bucket**, under the `games/` prefix. It never lists or deletes the quarantine upload bucket.
- It only considers keys matching `games/{game UUID}/versions/{version UUID}/{relative path}`.
- Every object must be older than the configured grace period (default 1 day; minimum 1 day).
- A matching `game_versions` row must exist, its `game_id` must match the key, its status must be `quarantined`, and `inspected_object_key` must be NULL.
- Missing database rows, published/reviewable/preview-ready versions, mismatched IDs, malformed keys and recent objects are retained.
- Database lookup or listing errors abort before the deletion phase. Delete errors are surfaced and cause a non-zero run.
- Deletion is explicit opt-in. Without `R2_GC_APPLY=true`, the command is dry-run only.

The command intentionally does not delete abandoned quarantine ZIP uploads, unknown database records, rejected human-review builds, or objects associated with any non-quarantined version.

## Run a dry-run

From the `worker/` directory, provide the same service credentials used by the ZIP worker:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_INSPECTED`
- Optional `R2_ENDPOINT`
- Optional `R2_GC_GRACE_DAYS` (integer 1–365; default 1)

Run:

```sh
npm run reconcile:r2
```

Review `candidateCount` and the emitted candidate keys. Dry-run is the default.

## Apply deletion

Only after reviewing a dry-run report, explicitly set:

```sh
R2_GC_APPLY=true npm run reconcile:r2
```

Use a dedicated R2 token scoped to the inspected bucket with object-list permission restricted to `games/` and object-delete permission. Do not grant bucket administration or quarantine-bucket deletion permissions.

This is an operator-invoked one-shot command, not a scheduled job. Start with manual dry-runs and review the deletion report before considering automation. No production bucket, credentials, or scheduled cleanup are configured by this repository change.
