import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { GameBuildUploader } from "@/components/studio/GameBuildUploader";
import { GamePreview } from "@/components/studio/GamePreview";
import { VersionReleaseActions } from "@/components/studio/VersionReleaseActions";
import { ReleaseHistoryTimeline } from "@/components/studio/ReleaseHistoryTimeline";
import { ArenaBattleCreator } from "@/components/arena/ArenaBattleCreator";
import { ArenaBattleManager } from "@/components/arena/ArenaBattleManager";
import { updateGame } from "../actions";

type GameRecord = {
  id: string; title: string; slug: string; short_description: string;
  description: string; category: string; age_rating: string;
  learning_objectives: string[]; status: string; published_version_id: string | null;
  updated_at: string;
};
const errors: Record<string, string> = {
  "slug-taken": "That slug is already in use.",
  save: "Could not save changes.",
  "not-editable": "This game is not editable in its current state."
};

export default async function EditGamePage({ params, searchParams }: {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<{ error?: string; saved?: string; created?: string }>;
}) {
  const { gameId } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("games").select("*").eq("id", gameId).eq("owner_id", user.id).maybeSingle();
  if (!data) notFound();
  const game = data as GameRecord;
  const { data: versions } = await supabase.from("game_versions")
    .select("id,version_number,status,created_at,changelog")
    .eq("game_id", game.id).order("version_number", { ascending: false });
  const admin = createAdminClient();
  const { data: releaseEvents } = await admin.from("game_release_events")
    .select("id,game_version_id,event_type,details,created_at")
    .eq("game_id", game.id).order("created_at", { ascending: false }).limit(25);
  const versionNumbers = Object.fromEntries((versions || []).map((version) => [version.id, version.version_number]));
  const objectives = Array.isArray(game.learning_objectives) ? game.learning_objectives.join("\n") : "";

  return (
    <main className="site-shell studio-shell">
      <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/studio/games">All games</Link></header>
      <section className="studio-heading"><p className="eyebrow">GAME RECORD · DRAFT MANAGEMENT</p><div className="studio-heading-row"><div><h1>{game.title}</h1><p className="muted-copy">/{game.slug} · Updated {new Date(game.updated_at).toLocaleString("vi-VN")}</p></div><span className={"status-pill status-" + game.status}>{game.status.replace("_", " ")}</span></div></section>
      {query.saved || query.created ? <p className="notice success">Game draft saved.</p> : null}
      {query.error && errors[query.error] ? <p className="notice error">{errors[query.error]}</p> : null}
      {game.status !== "draft" && game.status !== "rejected" ? <p className="notice">This record is read-only while its review or publication state is active.</p> : <form action={updateGame} className="studio-form">
        <input type="hidden" name="id" value={game.id} />
        <label>Game title<input name="title" required maxLength={100} defaultValue={game.title} /></label>
        <label>URL slug<input name="slug" required maxLength={80} defaultValue={game.slug} /></label>
        <label>Short description<input name="short_description" maxLength={180} defaultValue={game.short_description} /></label>
        <label>Full description<textarea name="description" rows={5} maxLength={10000} defaultValue={game.description} /></label>
        <div className="form-grid">
          <label>Learning category<select name="category" defaultValue={game.category}><option value="general">General</option><option value="math">Math</option><option value="science">Science</option><option value="language">Language</option><option value="logic">Logic</option><option value="coding">Coding</option><option value="arts">Arts</option><option value="history">History</option></select></label>
          <label>Age rating<select name="age_rating" defaultValue={game.age_rating}><option value="all">All ages</option><option value="3+">3+</option><option value="6+">6+</option><option value="9+">9+</option><option value="12+">12+</option><option value="16+">16+</option></select></label>
        </div>
        <label>Learning objectives <span className="muted-copy">(one per line, up to 10)</span><textarea name="learning_objectives" rows={4} defaultValue={objectives} /></label>
        <div className="form-actions"><Link className="button secondary" href="/studio/games">Cancel</Link><button className="button primary" type="submit">Save changes →</button></div>
      </form>}
      <section className="version-placeholder">
        <p className="eyebrow">BUILD VERSIONS</p>
        <h2>Uploaded versions</h2>
        {!versions?.length ? <p className="muted-copy">No build versions yet.</p> : (
          <div className="version-list">
            {versions.map((version) => (
              <div className="version-list-item" key={version.id}>
                <div className="version-list-meta">
                  <strong>Version {version.version_number}</strong>
                  <span className={"status-pill status-" + version.status}>{version.status.replace("_", " ")}</span>
                </div>
                {version.status === "preview_ready" ? (
                  <>
                    <GamePreview versionId={version.id} versionNumber={version.version_number} />
                    <VersionReleaseActions gameId={game.id} versionId={version.id} status={version.status} changelog={version.changelog} />
                  </>
                ) : (
                  <>
                    <p className="muted-copy">This version is not currently available for preview or release actions.</p>
                    <VersionReleaseActions gameId={game.id} versionId={version.id} status={version.status} changelog={version.changelog} />
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      <ReleaseHistoryTimeline events={releaseEvents || []} versionNumbers={versionNumbers} />
      <section className="version-placeholder arena-studio-panel">
        <p className="eyebrow">PLAYTEST ARENA</p>
        <h2>Compare two builds</h2>
        <p className="muted-copy">Invite players to test two inspected versions in randomized order and vote once.</p>
        <ArenaBattleCreator gameId={game.id} versions={(versions || []).filter((version) => ["preview_ready", "approved", "published", "superseded"].includes(version.status)).map((version) => ({ id: version.id, version_number: version.version_number, status: version.status }))} />
        <Link className="button secondary" href={"/arena/games/" + game.id}>View community rankings →</Link>
        <ArenaBattleManager gameId={game.id} />
      </section>
      <GameBuildUploader gameId={game.id} disabled={game.status !== "draft" && game.status !== "rejected" && game.status !== "published"} />
    </main>
  );
}
