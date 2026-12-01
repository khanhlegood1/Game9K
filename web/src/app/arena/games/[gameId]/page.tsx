import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArenaLeaderboard } from "@/components/arena/ArenaLeaderboard";

export const dynamic = "force-dynamic";

export default async function ArenaGamePage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) notFound();
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) redirect("/login");
  const admin = createAdminClient();
  const { data: game } = await admin.from("games").select("id,title,slug").eq("id", gameId).maybeSingle();
  if (!game) notFound();
  return <main className="site-shell studio-shell arena-shell">
    <header className="topbar"><Link className="brand" href="/arena"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/arena">Arena</Link></header>
    <section className="studio-heading"><p className="eyebrow">ARENA · GAME RANKINGS</p><h1>{game.title}</h1><p className="muted-copy">Build rankings from anonymous head-to-head player comparisons.</p></section>
    <ArenaLeaderboard gameId={game.id} />
  </main>;
}
