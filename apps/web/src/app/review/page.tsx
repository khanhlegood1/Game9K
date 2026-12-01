import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReviewPreview } from "@/components/review/ReviewPreview";
import { ReviewDecisionPanel } from "@/components/review/ReviewDecisionPanel";

export const dynamic = "force-dynamic";

export default async function ReviewQueuePage() {
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) redirect("/login");
  const admin = createAdminClient();
  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some(({ role }) => role === "reviewer" || role === "admin")) redirect("/studio");

  const { data: versions, error } = await admin.from("game_versions")
    .select("id,game_id,version_number,status,created_at,submitted_at,changelog,manifest,scan_report")
    .eq("status", "in_review").order("submitted_at", { ascending: true });
  if (error) throw new Error("Could not load the review queue.");
  const versionIds = (versions || []).map((version) => version.id);
  const { data: decisions } = versionIds.length
    ? await admin.from("review_decisions").select("game_version_id,gate").in("game_version_id", versionIds)
    : { data: [] };
  const gatesByVersion = new Map<string, string[]>();
  for (const decision of decisions || []) {
    const current = gatesByVersion.get(decision.game_version_id) || [];
    current.push(decision.gate);
    gatesByVersion.set(decision.game_version_id, current);
  }
  const gameIds = Array.from(new Set((versions || []).map((version) => version.game_id)));
  const { data: games } = gameIds.length
    ? await admin.from("games").select("id,title,slug,owner_id").in("id", gameIds)
    : { data: [] };
  const gameById = new Map((games || []).map((game) => [game.id, game]));

  return (
    <main className="site-shell studio-shell">
      <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/studio">Studio</Link></header>
      <section className="studio-heading"><p className="eyebrow">CURATION · REVIEW QUEUE</p><h1>Version review</h1><p className="muted-copy">Review the inspected build and record a decision for each independent gate.</p></section>
      {!versions?.length ? <p className="notice">No versions are waiting for review.</p> : (
        <div className="version-list">
          {versions.map((version) => {
            const game = gameById.get(version.game_id);
            if (!game || game.owner_id === user.id) return null;
            return (
              <article className="version-list-item" key={version.id}>
                <div className="version-list-meta"><div><p className="eyebrow">{game.slug}</p><h2>{game.title} · v{version.version_number}</h2></div><span className="status-pill status-in_review">in review</span></div>
                <p className="muted-copy">Submitted {new Date(version.submitted_at || version.created_at).toLocaleString("vi-VN")}</p>
                <h3>Changelog</h3><p>{version.changelog || "No changelog supplied."}</p>
                <details><summary>Technical inspection report</summary><pre className="review-json">{JSON.stringify({ scan_report: version.scan_report, manifest: version.manifest }, null, 2)}</pre></details>
                <ReviewPreview versionId={version.id} />
                <ReviewDecisionPanel versionId={version.id} completedGates={gatesByVersion.get(version.id) || []} />
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
