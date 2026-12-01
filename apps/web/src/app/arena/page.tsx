import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ArenaDiscovery } from "@/components/arena/ArenaDiscovery";

export const dynamic = "force-dynamic";

export default async function ArenaPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return <main className="site-shell studio-shell arena-shell">
    <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/studio">STUDIO</Link><Link href="/arena">ARENA</Link></nav><Link className="button secondary" href="/studio">Studio</Link></header>
    <section className="studio-heading"><p className="eyebrow">COMMUNITY · PLAYTEST ARENA</p><h1>Play both. Pick the better build.</h1><p className="muted-copy">Real players compare real builds. Version order is randomized, votes are private, and results improve with every fair comparison.</p></section>
    <ArenaDiscovery />
  </main>;
}
