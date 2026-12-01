# Worker Admin Recovery Controls

The `/admin/worker-ops` page exposes two narrowly scoped recovery actions to authenticated administrators.

## Retry a quarantined build

- Available only while the version is `quarantined` and retains a non-empty original quarantine object key.
- Intended for operator-confirmed transient infrastructure failures. It reprocesses the same immutable ZIP; it does not modify or replace the uploaded build.
- Resets the bounded inspection attempt counter, clears any lease fields and makes the job immediately eligible for the worker queue.
- A malformed or unsafe ZIP will be rejected again. Do not use retry to bypass validation.

## Requeue an expired lease

- Available only while the version is `scanning` and its lease expiry is at or before database time.
- A current, unexpired lease cannot be requeued by an administrator.
- Clears the stale lease token and expiry, resets attempts and makes the job immediately eligible for a new worker claim.

## Security and audit guarantees

- UI server actions re-check the signed-in user and admin role.
- Mutations use authenticated Supabase RPC calls; they do not use the service-role client.
- Each RPC is SECURITY DEFINER with an empty search path, independently checks `auth.uid()` against `user_roles`, locks the version row, validates the current state and requires a reason of 8–500 characters.
- The audit event insert and version state transition occur in the same database transaction. If either fails, both roll back.
- Actor identity is derived from the JWT, never supplied by the browser.
- The append-only audit event stores the action, version, reason and bounded prior-state metadata.
- These controls do not expose direct database writes, lease tokens, quarantine object keys or arbitrary status changes.

The database migration is covered by `supabase/tests/database/worker_admin_controls.test.sql`. CI uses an isolated PostgreSQL database; it does not apply the migration to a hosted Supabase project.
