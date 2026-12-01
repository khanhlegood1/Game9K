import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import GameCatalog, { type CatalogGame } from "./GameCatalog";

export const dynamic = "force-dynamic";

export default async function GamesPage() {
  const admin = createAdminClient();
  const { data } = await admin.from("games")
    .select("id,slug,title,short_description,category,age_rating,learning_objectives,updated_at")
    .eq("status", "published").not("published_version_id", "is", null)
    .order("updated_at", { ascending: false }).limit(60);
  const games: CatalogGame[] = (data || []).map((game) => ({
    id: game.id, slug: game.slug, title: game.title,
    shortDescription: game.short_description, category: game.category,
    ageRating: game.age_rating,
    learningObjectives: Array.isArray(game.learning_objectives) ? game.learning_objectives.filter((item): item is string => typeof item === "string") : []
  }));
  return <main className="site-shell games-shell">
    <header className="topbar">
      <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
      <nav aria-label="Game navigation"><Link href="/games">PLAY</Link><Link href="/arena">ARENA</Link><Link href="/kinship">KINSHIP</Link><Link href="/loyalty">LOYALTY</Link><Link href="/studio">STUDIO</Link></nav>
      <Link className="sign-in" href="/">HOME</Link>
    </header>
    <section className="studio-heading games-heading">
      <p className="eyebrow">THE GAME9K ARCADE</p>
      <h1>Find your next <span className="mint">level.</span></h1>
      <p className="muted-copy">Play curated browser games. Learn by doing. Build your progress as you go.</p>
    </section>
    <GameCatalog games={games} />
  </main>;
}
