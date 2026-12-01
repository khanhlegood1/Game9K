# ZIP Worker Monitoring and Operational Alerts

## Signals

The ZIP inspection worker writes two independent liveness signals:

1. A local heartbeat file at `/tmp/game9k-worker-health`, used by Docker healthcheck to detect a stopped event loop.
2. A remote heartbeat row in `public.zip_worker_heartbeats`, refreshed through the service-role-only `record_zip_worker_heartbeat` RPC every 15 seconds.

Remote heartbeat reporting is best-effort. A temporary Supabase failure is logged as `worker_heartbeat_failed` and does not prevent the worker from polling or processing uploads. The local container healthcheck remains independent.

Set a unique `WORKER_INSTANCE_ID` for each worker replica. The Compose default is `game9k-worker-01`; when scaling replicas, assign a distinct stable ID to each instance to avoid heartbeat rows overwriting one another.

## Admin dashboard thresholds

The admin-only `/admin/worker-ops` page calls the service-role-only `get_zip_worker_ops_metrics` RPC after verifying the signed-in administrator role and refreshes its server data every 30 seconds.

- **Online worker:** remote heartbeat no older than 90 seconds.
- **Stale worker:** no heartbeat within 90 seconds; shown as a critical dashboard alert.
- **Queue backlog:** oldest completed upload still in `uploaded` state for more than 5 minutes; shown as critical.
- **Expired lease:** a `scanning` version has a lease expiry at or before database time; shown as warning.
- **R2 cleanup issue:** one or more recorded cleanup errors in a version scan report; shown as warning.
- **No known worker:** no heartbeat has ever been recorded; shown as a warning, not as proof that a worker process is down.

Queue metrics are global aggregates and are not restricted to the 150 rows shown in the detailed table.

## Security

- Heartbeat and metrics table access is revoked from public, anon, authenticated and direct service-role table access.
- The worker can write heartbeat data only through the service-role-only SECURITY DEFINER RPC.
- The admin dashboard reads metrics through a separate service-role-only RPC after checking the user's admin role.
- Heartbeat metadata is limited to non-secret runtime details (Node version and worker application identifier), with a 4 KiB database bound.
- Worker IDs are identifiers, not credentials. Never put access tokens, object keys or environment values in heartbeat metadata.

## Scope and limitations

These are dashboard threshold alerts, not external notifications. No email, Slack, PagerDuty or SMS integration is configured by this change. The remote heartbeat proves that the worker process can periodically reach Supabase; it does not prove that R2 is reachable or that an upload was successfully processed. The local Docker healthcheck measures event-loop liveness only.

The migration is validated by isolated PostgreSQL CI. It is not automatically applied to a hosted Supabase project, and the dashboard will show monitoring unavailable until the migration is applied there.
