# Worker Admin Audit Trail

GAME9K records privileged Worker operations in `public.worker_admin_audit_events`.

## Security properties

- Actor identity comes from the authenticated Supabase session (`auth.uid()`); callers cannot impersonate another administrator.
- The RPC checks the caller's `admin` role.
- Authenticated clients cannot read or write the table directly. The trusted server role has read-only access.
- The only write path is `record_worker_admin_event(...)`; actions are allow-listed, metadata is a JSON object capped at 8 KiB, and reasons are capped at 500 characters.
- Database triggers reject UPDATE and DELETE, including privileged database sessions.
- Events can reference immutable game versions; foreign-key restrictions preserve referenced records.
- This migration adds the audit foundation only. It does not add retry/requeue endpoints or execute worker operations.

## Recording an event

Call the RPC from a server-side Supabase client carrying the signed-in administrator's user session. Do not use a service-role client for the RPC: actor identity must come from the administrator JWT. Read history only after the application's admin authorization check, using the server-only service-role client.

Allowed actions: `retry_requested`, `requeue_requested`, `quarantine_requested`, `reconciliation_apply_requested`, `inspection_replay_requested`.

Never place credentials, signed URLs, raw ZIP contents, lease tokens, or private R2 object keys in reason or metadata.
