import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";

export default async function StudioPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const displayName = typeof user.user_metadata.display_name === "string" ? user.user_metadata.display_name : user.email ?? "Creator";
  const { count } = await supabase.from("games").select("*", { count: "exact", head: true }).eq("owner_id", user.id);

  return (
    <main className="site-shell studio-shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <form action={signOut}><button className="button secondary" type="submit">Sign out</button></form>
      </header>
      <section className="culture-panel studio-welcome">
        <p className="eyebrow">CREATOR WORKSPACE · EARLY ACCESS</p>
        <h2>Welcome, {displayName}.</h2>
        <p className="muted-copy">Create and manage your game records. Every game starts as a private draft; publishing requires a reviewed, approved build.</p>
        <div className="studio-actions"><Link className="button primary" href="/studio/games/new">＋ Create a game</Link><Link className="button secondary" href="/studio/games">Manage games</Link></div>
      </section>
      <section className="studio-stats"><div><span className="eyebrow">YOUR GAMES</span><strong>{count ?? 0}</strong><span className="muted-copy">Game records owned by you</span></div><div><span className="eyebrow">PUBLISHING</span><strong>Review first</strong><span className="muted-copy">No direct client-side publishing</span></div><div><span className="eyebrow">BUILDS</span><strong>Next</strong><span className="muted-copy">Secure ZIP upload pipeline</span></div></section>
    </main>
  );
}
