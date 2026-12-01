import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArenaBattleClient } from "@/components/arena/ArenaBattleClient";

export const dynamic = "force-dynamic";

export default async function ArenaBattlePage({ params }: { params: Promise<{ battleId: string }> }) {
  const { battleId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(battleId)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const admin = createAdminClient();
  const { data: battle } = await admin.from("playtest_battles").select("id,game_id,status").eq("id", battleId).maybeSingle();
  if (!battle || battle.status !== "open") notFound();
  const { data: game } = await admin.from("games").select("title,slug").eq("id", battle.game_id).maybeSingle();
  if (!game) notFound();
  return <main className="site-shell studio-shell arena-shell">
    <header className="topbar"><Link className="brand" href="/arena"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/arena">Back to Arena</Link></header>
    <section className="studio-heading"><p className="eyebrow">PLAYTEST ARENA · {game.slug}</p><h1>{game.title}</h1><p className="muted-copy">Two builds, randomized order, one private vote.</p></section>
    <ArenaBattleClient battleId={battle.id} />
  </main>;
}
