import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { retryQuarantinedInspection, requeueExpiredInspection } from "./actions";
import "./worker-ops.css";

export const dynamic = "force-dynamic";

type WorkerVersion = {
  id: string;
  game_id: string;
  version_number: number;
  status: string;
  scan_attempts: number | null;
  scan_lease_expires_at: string | null;
  scan_next_attempt_at: string | null;
  scan_started_at: string | null;
  created_at: string;
  scan_report: Record<string, unknown> | null;
};
type Game = { id: string; title: string; slug: string };
type WorkerAuditEvent = { id: string; actor_user_id: string; action: string; game_version_id: string | null; reason: string; created_at: string };

function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Invalid timestamp" : date.toLocaleString();
}
function reportReason(report: Record<string, unknown> | null) {
  const reason = report?.reason;
  return typeof reason === "string" ? reason : "—";
}
function cleanupErrorCount(report: Record<string, unknown> | null) {
  return Array.isArray(report?.cleanup_errors) ? report.cleanup_errors.length : 0;
}

export default async function AdminWorkerOperationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  if (!roles?.some((item) => item.role === "admin")) redirect("/studio?error=admin-required");

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("game_versions")
    .select("id,game_id,version_number,status,scan_attempts,scan_lease_expires_at,scan_next_attempt_at,scan_started_at,created_at,scan_report")
    .in("status", ["uploaded", "scanning", "quarantined"])
    .order("created_at", { ascending: false })
    .limit(150);

  const { data: auditData, error: auditError } = await admin
    .from("worker_admin_audit_events")
    .select("id,actor_user_id,action,game_version_id,reason,created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const auditEvents = (auditData || []) as WorkerAuditEvent[];
  const versions = (data || []) as WorkerVersion[];
  const gameIds = [...new Set(versions.map((version) => version.game_id))];
  const { data: gameData } = gameIds.length
    ? await admin.from("games").select("id,title,slug").in("id", gameIds)
    : { data: [] as Game[] };
  const games = new Map(((gameData || []) as Game[]).map((game) => [game.id, game]));
  // Use the database clock so lease/retry comparisons share the worker's time source.
  const { data: databaseNow } = await admin.rpc("launchpad_server_time");
  const now = databaseNow ? Date.parse(databaseNow) : Number.NaN;
  const scanning = versions.filter((version) => version.status === "scanning");
  const queued = versions.filter((version) => version.status === "uploaded");
  const quarantined = versions.filter((version) => version.status === "quarantined");
  const expiredLeases = scanning.filter((version) => version.scan_lease_expires_at && new Date(version.scan_lease_expires_at).getTime() <= now);
  const retryDue = queued.filter((version) => version.scan_next_attempt_at && new Date(version.scan_next_attempt_at).getTime() <= now);
  const cleanupIssues = versions.filter((version) => cleanupErrorCount(version.scan_report) > 0);

  return (
    <main className="site-shell worker-ops-shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <nav><Link href="/studio">STUDIO</Link><Link href="/admin/curriculum">CURRICULUM</Link><Link href="/admin/launchpad">LAUNCHPAD</Link></nav>
        <span className="admin-top-label">ADMIN · WORKER OPS</span>
      </header>

      <section className="worker-ops-heading">
        <p className="eyebrow">PLATFORM OPERATIONS · ZIP INSPECTION</p>
        <h1>Worker <span className="mint">Operations.</span></h1>
        <p className="muted-copy">Read-only visibility into inspection queue state, lease expiry, retry scheduling and recorded R2 cleanup failures.</p>
        <div className="worker-ops-meta"><span>Latest 150 active / quarantined versions</span><span>Database time {databaseNow ? dateLabel(databaseNow) : "Unavailable"}</span></div>
      </section>

      {params.worker_action ? <section className="worker-ops-notice worker-ops-notice-success">Worker operation accepted and recorded in the administrator audit trail.</section> : null}
      {params.worker_error ? <section className="worker-ops-error">Worker operation was not completed. Check the version state, reason and administrator permissions.</section> : null}
      {error ? <section className="worker-ops-error">Could not load worker records. Check the server-side Supabase configuration and schema migration state.</section> : null}

      <section className="worker-ops-stats">
        <article><span>QUEUED / RETRYING</span><strong>{queued.length}</strong><small>{retryDue.length} retry windows currently due</small></article>
        <article><span>SCANNING</span><strong>{scanning.length}</strong><small>{expiredLeases.length} leases expired</small></article>
        <article><span>QUARANTINED</span><strong>{quarantined.length}</strong><small>Terminal or rejected builds</small></article>
        <article><span>R2 CLEANUP ISSUES</span><strong>{cleanupIssues.length}</strong><small>Versions with recorded cleanup errors</small></article>
      </section>

      <section className="worker-ops-panel">
        <div className="worker-ops-panel-head"><div><p className="eyebrow">QUEUE VISIBILITY</p><h2>Inspection jobs</h2></div><span>{versions.length} records</span></div>
        {versions.length ? <div className="worker-ops-table-wrap"><table className="worker-ops-table">
          <thead><tr><th>Game / version</th><th>Status</th><th>Attempts</th><th>Lease expires</th><th>Next retry</th><th>Last scan reason</th><th>R2 cleanup</th><th>Admin recovery</th></tr></thead>
          <tbody>{versions.map((version) => {
            const game = games.get(version.game_id);
            const leaseExpired = version.status === "scanning" && version.scan_lease_expires_at && new Date(version.scan_lease_expires_at).getTime() <= now;
            const retryIsDue = version.status === "uploaded" && version.scan_next_attempt_at && new Date(version.scan_next_attempt_at).getTime() <= now;
            const cleanupErrors = cleanupErrorCount(version.scan_report);
            return <tr key={version.id}>
              <td><strong>{game?.title || "Unknown game"}</strong><small>{game ? "/" + game.slug : version.game_id.slice(0, 8)} · v{version.version_number}</small><small className="worker-ops-id">{version.id}</small></td>
              <td><span className={"status-pill status-" + version.status}>{version.status}</span>{leaseExpired ? <small className="worker-ops-warning">Lease expired</small> : null}{retryIsDue ? <small className="worker-ops-warning">Retry due</small> : null}</td>
              <td>{version.scan_attempts ?? 0} / 5</td>
              <td>{dateLabel(version.scan_lease_expires_at)}</td>
              <td>{dateLabel(version.scan_next_attempt_at)}</td>
              <td>{reportReason(version.scan_report)}</td>
              <td>{cleanupErrors ? <span className="worker-ops-warning">{cleanupErrors} error(s)</span> : <span className="worker-ops-muted">None recorded</span>}</td>
              <td>
                {version.status === "quarantined" ? <form action={retryQuarantinedInspection} className="worker-ops-action-form">
                  <input type="hidden" name="version_id" value={version.id}/>
                  <label>Reason<input name="reason" required minLength={8} maxLength={500} placeholder="Why retry this build?"/></label>
                  <button className="worker-ops-action-button" type="submit">Retry scan</button>
                </form> : leaseExpired ? <form action={requeueExpiredInspection} className="worker-ops-action-form">
                  <input type="hidden" name="version_id" value={version.id}/>
                  <label>Reason<input name="reason" required minLength={8} maxLength={500} placeholder="Why requeue this lease?"/></label>
                  <button className="worker-ops-action-button" type="submit">Requeue job</button>
                </form> : <span className="worker-ops-muted">No action</span>}
              </td>
            </tr>;
          })}</tbody>
        </table></div> : <div className="worker-ops-empty">No matching inspection records in the latest 150 versions.</div>}
      </section>


      <section className="worker-ops-panel worker-ops-audit-panel">
        <div className="worker-ops-panel-head"><div><p className="eyebrow">SECURITY · APPEND-ONLY</p><h2>Admin audit history</h2></div><span>Latest 100 events</span></div>
        {auditError ? <div className="worker-ops-error">Could not load audit history. Verify the audit migration and server-side database permissions.</div> : auditEvents.length ? <div className="worker-ops-table-wrap"><table className="worker-ops-table worker-ops-audit-table">
          <thead><tr><th>Time</th><th>Administrator</th><th>Action</th><th>Game version</th><th>Reason</th></tr></thead>
          <tbody>{auditEvents.map((event) => <tr key={event.id}>
            <td>{dateLabel(event.created_at)}</td>
            <td><code>{event.actor_user_id.slice(0, 8)}…</code></td>
            <td><span className="status-pill status-scanning">{event.action}</span></td>
            <td>{event.game_version_id ? <code>{event.game_version_id}</code> : <span className="worker-ops-muted">—</span>}</td>
            <td>{event.reason || <span className="worker-ops-muted">No reason supplied</span>}</td>
          </tr>)}</tbody>
        </table></div> : <div className="worker-ops-empty">No privileged administrator events have been recorded.</div>}
        <p className="worker-ops-audit-footnote">Audit records are append-only. This view intentionally omits internal metadata and storage object keys.</p>
      </section>

      <section className="worker-ops-notes">
        <div><h3>Operational interpretation</h3><p><strong>Expired lease</strong> means the lease timestamp has passed; the worker claim loop is responsible for reclaiming eligible jobs.</p><p><strong>Retry due</strong> means the database retry timestamp is at or before the page load time. It does not prove a worker is currently polling.</p><p><strong>Cleanup issue</strong> is derived from persisted <code>scan_report.cleanup_errors</code>; investigate the associated R2 object keys and logs before manual remediation.</p></div>
        <div><h3>Safety boundary</h3><p>This page does not expose lease tokens, service-role credentials, quarantine object keys, or privileged retry / delete actions. R2 orphan reconciliation remains a separate operator-invoked dry-run command.</p><Link href="/admin/launchpad">Open Launchpad administration →</Link></div>
      </section>
    </main>
  );
}
