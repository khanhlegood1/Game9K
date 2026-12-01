import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { retryQuarantinedInspection, requeueExpiredInspection } from "./actions";
import WorkerOpsAutoRefresh from "./auto-refresh";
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
type WorkerHeartbeat = { worker_id: string; last_seen_at: string; metadata: Record<string, unknown> | null };
type WorkerOpsMetrics = {
  queued?: number; retry_due?: number; scanning?: number; expired_leases?: number;
  quarantined?: number; cleanup_issues?: number; oldest_queued_at?: string | null;
  workers?: WorkerHeartbeat[];
};

function dateLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Invalid timestamp" : date.toLocaleString();
}
function reportReason(report: Record<string, unknown> | null) {
  const reason = report?.reason;
  return typeof reason === "string" ? reason : "—";
}
function malwareVerdict(report: Record<string, unknown> | null) {
  const value = report?.malware_scan;
  return typeof value === "string" ? value : "unknown";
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
    .in("status", ["uploaded", "scanning", "quarantined", "preview_ready"])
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
  const { data: metricsData, error: metricsError } = await admin.rpc("get_zip_worker_ops_metrics");
  const metrics = (metricsData && typeof metricsData === "object" ? metricsData : {}) as WorkerOpsMetrics;
  const workers = Array.isArray(metrics.workers) ? metrics.workers : [];
  const activeWorkers = workers.filter((worker) => {
    const seen = Date.parse(worker.last_seen_at);
    return Number.isFinite(seen) && Number.isFinite(now) && now - seen <= 90_000;
  });
  const staleWorkers = workers.filter((worker) => !activeWorkers.some((active) => active.worker_id === worker.worker_id));
  const oldestQueuedAgeSeconds = metrics.oldest_queued_at && Number.isFinite(now)
    ? Math.max(0, Math.floor((now - Date.parse(metrics.oldest_queued_at)) / 1000))
    : 0;
  const monitoringAlerts: { level: "warning" | "critical"; message: string }[] = [];
  if (!metricsError && workers.length === 0) monitoringAlerts.push({ level: "warning", message: "No worker heartbeat has been recorded yet. Confirm WORKER_INSTANCE_ID, Supabase credentials and the monitoring migration." });
  if (staleWorkers.length > 0) monitoringAlerts.push({ level: "critical", message: staleWorkers.length + " worker instance(s) have not reported a heartbeat within 90 seconds." });
  if ((metrics.queued || 0) > 0 && oldestQueuedAgeSeconds > 300) monitoringAlerts.push({ level: "critical", message: "The oldest queued upload has waited more than 5 minutes. Check worker polling and Supabase/R2 connectivity." });
  if ((metrics.expired_leases || 0) > 0) monitoringAlerts.push({ level: "warning", message: (metrics.expired_leases || 0) + " inspection lease(s) are expired and awaiting worker reclaim or admin review." });
  if ((metrics.cleanup_issues || 0) > 0) monitoringAlerts.push({ level: "warning", message: (metrics.cleanup_issues || 0) + " version(s) contain recorded R2 partial-cleanup errors." });
  const scanning = versions.filter((version) => version.status === "scanning");
  const queued = versions.filter((version) => version.status === "uploaded");
  const quarantined = versions.filter((version) => version.status === "quarantined");
  const expiredLeases = scanning.filter((version) => version.scan_lease_expires_at && new Date(version.scan_lease_expires_at).getTime() <= now);
  const retryDue = queued.filter((version) => version.scan_next_attempt_at && new Date(version.scan_next_attempt_at).getTime() <= now);
  const cleanupIssues = versions.filter((version) => cleanupErrorCount(version.scan_report) > 0);
  const malwareCounts = versions.reduce((counts, version) => {
    const verdict = malwareVerdict(version.scan_report);
    if (verdict === "clean") counts.clean += 1;
    else if (verdict === "infected") counts.infected += 1;
    else if (verdict === "not_configured") counts.notConfigured += 1;
    else if (verdict === "pending") counts.pending += 1;
    else counts.unknown += 1;
    return counts;
  }, { clean: 0, infected: 0, notConfigured: 0, pending: 0, unknown: 0 });

  return (
    <main className="site-shell worker-ops-shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <nav><Link href="/studio">STUDIO</Link><Link href="/admin/curriculum">CURRICULUM</Link><Link href="/admin/launchpad">LAUNCHPAD</Link></nav>
        <span className="admin-top-label">ADMIN · WORKER OPS</span><WorkerOpsAutoRefresh />
      </header>

      <section className="worker-ops-heading">
        <p className="eyebrow">PLATFORM OPERATIONS · ZIP INSPECTION</p>
        <h1>Worker <span className="mint">Operations.</span></h1>
        <p className="muted-copy">Live worker heartbeats, global queue metrics, lease expiry, retry scheduling and operational alerts.</p>
        <div className="worker-ops-meta"><span>Latest 150 active / quarantined versions</span><span>Database time {databaseNow ? dateLabel(databaseNow) : "Unavailable"}</span></div>
      </section>

      {params.worker_action ? <section className="worker-ops-notice worker-ops-notice-success">Worker operation accepted and recorded in the administrator audit trail.</section> : null}
      {params.worker_error ? <section className="worker-ops-error">Worker operation was not completed. Check the version state, reason and administrator permissions.</section> : null}
      {error ? <section className="worker-ops-error">Could not load worker records. Check the server-side Supabase configuration and schema migration state.</section> : null}

      <section className="worker-ops-stats">
        <article><span>QUEUED / RETRYING · GLOBAL</span><strong>{metricsError ? queued.length : metrics.queued ?? 0}</strong><small>{metricsError ? retryDue.length : metrics.retry_due ?? 0} retry windows currently due</small></article>
        <article><span>SCANNING · GLOBAL</span><strong>{metricsError ? scanning.length : metrics.scanning ?? 0}</strong><small>{metricsError ? expiredLeases.length : metrics.expired_leases ?? 0} leases expired</small></article>
        <article><span>QUARANTINED · GLOBAL</span><strong>{metricsError ? quarantined.length : metrics.quarantined ?? 0}</strong><small>All recorded versions</small></article>
        <article><span>R2 CLEANUP ISSUES · GLOBAL</span><strong>{metricsError ? cleanupIssues.length : metrics.cleanup_issues ?? 0}</strong><small>Versions with recorded cleanup errors</small></article>
      </section>

      <section className="worker-ops-panel worker-ops-monitoring-panel">
        <div className="worker-ops-panel-head"><div><p className="eyebrow">FLEET HEALTH · REMOTE HEARTBEATS</p><h2>Worker monitoring</h2></div><span>{activeWorkers.length} online / {workers.length} known</span></div>
        {metricsError ? <div className="worker-ops-error">Global monitoring metrics are unavailable. Apply the worker monitoring migration and verify service-role database access.</div> : null}
        {monitoringAlerts.map((alert, index) => <div className={"worker-ops-alert worker-ops-alert-" + alert.level} key={index}>{alert.message}</div>)}
        {!monitoringAlerts.length && !metricsError ? <div className="worker-ops-alert worker-ops-alert-ok">No threshold alerts. Worker heartbeats and queue metrics are within configured limits.</div> : null}
        {workers.length ? <div className="worker-ops-workers">
          {workers.map((worker) => {
            const seen = Date.parse(worker.last_seen_at);
            const age = Number.isFinite(now) && Number.isFinite(seen) ? Math.max(0, Math.floor((now - seen) / 1000)) : null;
            const online = age !== null && age <= 90;
            return <article className="worker-ops-worker" key={worker.worker_id}>
              <span className={"worker-ops-worker-dot " + (online ? "is-online" : "is-stale")}/>
              <div><strong>{worker.worker_id}</strong><small>{online ? "Heartbeat " + age + "s ago" : "Stale · last seen " + dateLabel(worker.last_seen_at)}</small></div>
              <span className="worker-ops-muted">{typeof worker.metadata?.node === "string" ? worker.metadata.node : "Node version unknown"}</span>
            </article>;
          })}
        </div> : null}
        <p className="worker-ops-audit-footnote">Online threshold: heartbeat within 90 seconds. Queue backlog alert: oldest completed upload waiting over 5 minutes. These signals confirm heartbeat reporting, not successful end-to-end R2 processing.</p>
      </section>


      <section className="worker-ops-panel worker-ops-malware-panel">
        <div className="worker-ops-panel-head"><div><p className="eyebrow">BUILD SECURITY · CLAMAV</p><h2>Malware scan verdicts</h2></div><span>Latest {versions.length} relevant versions</span></div>
        <div className="worker-ops-malware-counts">
          <article><strong>{malwareCounts.clean}</strong><span>Clean</span></article>
          <article><strong>{malwareCounts.infected}</strong><span>Infected</span></article>
          <article><strong>{malwareCounts.notConfigured}</strong><span>Not configured</span></article>
          <article><strong>{malwareCounts.pending}</strong><span>Pending</span></article>
          <article><strong>{malwareCounts.unknown}</strong><span>Unknown / legacy</span></article>
        </div>
        <p className="worker-ops-audit-footnote">Counts reflect only the versions loaded below. “Not configured” means no malware scanner verdict was recorded; it must not be interpreted as clean.</p>
      </section>
      <section className="worker-ops-panel">
        <div className="worker-ops-panel-head"><div><p className="eyebrow">QUEUE VISIBILITY</p><h2>Inspection jobs</h2></div><span>{versions.length} records</span></div>
        {versions.length ? <div className="worker-ops-table-wrap"><table className="worker-ops-table">
          <thead><tr><th>Game / version</th><th>Status</th><th>Attempts</th><th>Lease expires</th><th>Next retry</th><th>Malware verdict</th><th>Last scan reason</th><th>R2 cleanup</th><th>Admin recovery</th></tr></thead>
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
              <td><span className={"worker-ops-malware-verdict verdict-" + malwareVerdict(version.scan_report)}>{malwareVerdict(version.scan_report)}</span></td>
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
