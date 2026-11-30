import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type GameRow = {
  id: string;
  title: string;
  slug: string;
  category: string;
  status: string;
  updated_at: string;
};

export default async function StudioGamesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase.from("games")
    .select("id,title,slug,category,status,updated_at")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });

  const games = (data ?? []) as GameRow[];

  return (
    <main className="site-shell studio-shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <Link className="button secondary" href="/studio">Studio overview</Link>
      </header>
      <section className="studio-heading">
        <p className="eyebrow">CREATOR WORKSPACE</p>
        <div className="studio-heading-row"><div><h1>Your games</h1><p className="muted-copy">Manage your game records and prepare drafts for their first build.</p></div><Link className="button primary" href="/studio/games/new">＋ Create game</Link></div>
      </section>
      {error ? <p className="notice error">Could not load games. Check your Supabase connection and table policies.</p> : null}
      {games.length ? <div className="game-list">
        {games.map((game) => <Link className="game-row" href={`/studio/games/${game.id}`} key={game.id}>
          <div><strong>{game.title}</strong><span className="muted-copy">/{game.slug} · {game.category}</span></div>
          <div className="game-row-meta"><span className={`status-pill status-${game.status}`}>{game.status.replace("_", " ")}</span><span className="muted-copy">{new Date(game.updated_at).toLocaleDateString("vi-VN")}</span></div>
        </Link>)}
      </div> : <div className="empty-state"><span className="empty-mark">9K</span><h2>Your first game starts here.</h2><p>Create a game record, define its learning goals, then add a version when the secure upload pipeline is ready.</p><Link className="button primary" href="/studio/games/new">Create your first game</Link></div>}
    </main>
  );
}
