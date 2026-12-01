import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";

export default async function StudioPage({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  const query = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const displayName = typeof user.user_metadata.display_name === "string" ? user.user_metadata.display_name : user.email ?? "Creator";
  const [{ count }, { data: roles }] = await Promise.all([
    supabase.from("games").select("*", { count: "exact", head: true }).eq("owner_id", user.id),
    supabase.from("user_roles").select("role").eq("user_id", user.id)
  ]);
  const canCreate = roles?.some(({ role }) => role === "developer" || role === "admin") ?? false;
  const canAdmin = roles?.some(({ role }) => role === "admin") ?? false;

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
        {query.error === "developer-access" ? <p className="notice">Developer access is approval-only. Your account currently has player access; contact the GAME9K team for creator review.</p> : null}
        {query.error === "access-check" ? <p className="notice error">We could not verify your account permissions. Please try again later.</p> : null}
        <div className="studio-actions">
          {canCreate ? <><Link className="button primary" href="/studio/games/new">＋ Create a game</Link><Link className="button secondary" href="/studio/games">Manage games</Link><Link className="button secondary" href="/arena">Playtest Arena</Link><Link className="button secondary" href="/loyalty">Player Loyalty</Link>{canAdmin ? <><Link className="button secondary" href="/admin/curriculum">Curriculum Studio</Link><Link className="button secondary" href="/admin/knowledge">Knowledge Studio</Link></> : null}</> : <span className="muted-copy">Creator tools are available to approved developer accounts.</span>}
        </div>
      </section>
      <section className="studio-stats"><div><span className="eyebrow">YOUR GAMES</span><strong>{count ?? 0}</strong><span className="muted-copy">Game records owned by you</span></div><div><span className="eyebrow">PUBLISHING</span><strong>Review first</strong><span className="muted-copy">No direct client-side publishing</span></div><div><span className="eyebrow">BUILDS</span><strong>Next</strong><span className="muted-copy">Secure ZIP upload pipeline</span></div></section>
    </main>
  );
}
