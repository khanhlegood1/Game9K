import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import LoyaltyDashboard from "./LoyaltyDashboard";

export const dynamic = "force-dynamic";

export default async function LoyaltyPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return <main className="site-shell studio-shell">
    <header className="topbar">
      <Link className="brand" href="/"><span className="brand-mark">9K</span><span>Game<span className="mint">9K</span></span></Link>
      <nav aria-label="Loyalty navigation"><Link href="/arena">Arena</Link><Link href="/studio">Studio</Link></nav>
      <Link className="sign-in" href="/">Home</Link>
    </header>
    <section className="studio-heading">
      <h1>Your growth, <span className="mint">in play.</span></h1>
      <p className="muted-copy">XP, daily quests, streak-ready activity and earned badges.</p>
    </section>
    <LoyaltyDashboard />
  </main>;
}
