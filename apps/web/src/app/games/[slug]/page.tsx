import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function GameDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) notFound();
  const admin = createAdminClient();
  const { data: game } = await admin.from("games")
    .select("id,slug,title,short_description,description,category,age_rating,learning_objectives,published_version_id")
    .eq("slug", slug).eq("status", "published").not("published_version_id", "is", null).maybeSingle();
  if (!game?.published_version_id) notFound();
  const { data: version } = await admin.from("game_versions")
    .select("version_number,changelog").eq("id", game.published_version_id).eq("game_id", game.id).eq("status", "published").maybeSingle();
  if (!version) notFound();
  const objectives = Array.isArray(game.learning_objectives) ? game.learning_objectives.filter((item): item is string => typeof item === "string") : [];
  return <main className="site-shell games-shell">
    <header className="topbar"><Link className="brand" href="/games"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/games">Browse games</Link></header>
    <section className="game-detail">
      <p className="eyebrow">CURATED GAME · {game.category}</p>
      <div className="game-detail-hero"><div><span className="status-pill status-published">REVIEWED & PUBLISHED</span><h1>{game.title}</h1><p className="game-detail-summary">{game.short_description}</p><div className="game-detail-meta"><span>Age: {game.age_rating}</span><span>Version {version.version_number}</span></div><Link className="button primary game-play-button" href={"/games/" + game.slug + "/play"}>Play now <span>→</span></Link></div><div className="game-detail-emblem">9K<span>PLAY</span></div></div>
      <div className="game-detail-body"><section><p className="eyebrow">ABOUT THIS GAME</p><h2>Play with purpose.</h2><p>{game.description || game.short_description || "Discover, experiment and learn through play."}</p>{version.changelog ? <p className="game-changelog"><strong>Latest release:</strong> {version.changelog}</p> : null}</section>
      <aside><p className="eyebrow">LEARNING OBJECTIVES</p>{objectives.length ? <ul>{objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul> : <p>Learning objectives will be added by the creator.</p>}</aside></div>
    </section>
  </main>;
}
