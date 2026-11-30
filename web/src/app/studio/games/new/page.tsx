import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createGame } from "../actions";

const errors: Record<string, string> = {
  title: "Title must contain 1–100 characters.",
  slug: "Use a lowercase URL slug with letters, numbers and hyphens.",
  metadata: "Choose a supported category and age rating.",
  "slug-taken": "That slug is already in use. Choose another one.",
  save: "Could not save the game. Check your connection and try again."
};

export default async function NewGamePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await searchParams;

  return (
    <main className="site-shell studio-shell">
      <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/studio/games">Back to games</Link></header>
      <section className="studio-heading"><p className="eyebrow">NEW GAME · STEP 1</p><h1>Create a game</h1><p className="muted-copy">Set up the game profile first. Your live catalogue remains untouched until a version passes review.</p></section>
      {error && errors[error] ? <p className="notice error">{errors[error]}</p> : null}
      <form action={createGame} className="studio-form">
        <label>Game title<input name="title" required maxLength={100} placeholder="e.g. Number Quest" /></label>
        <label>URL slug<input name="slug" maxLength={80} placeholder="number-quest (optional; generated from title)" /><small>Lowercase letters, numbers and hyphens.</small></label>
        <label>Short description<input name="short_description" maxLength={180} placeholder="A quick description players see in discovery." /></label>
        <label>Full description<textarea name="description" rows={5} maxLength={10000} placeholder="Explain the gameplay, learning experience and intended outcomes." /></label>
        <div className="form-grid">
          <label>Learning category<select name="category" defaultValue="general"><option value="general">General</option><option value="math">Math</option><option value="science">Science</option><option value="language">Language</option><option value="logic">Logic</option><option value="coding">Coding</option><option value="arts">Arts</option><option value="history">History</option></select></label>
          <label>Age rating<select name="age_rating" defaultValue="all"><option value="all">All ages</option><option value="3+">3+</option><option value="6+">6+</option><option value="9+">9+</option><option value="12+">12+</option><option value="16+">16+</option></select></label>
        </div>
        <label>Learning objectives <span className="muted-copy">(one per line, up to 10)</span><textarea name="learning_objectives" rows={4} placeholder={"Recognize number patterns\nPractice mental arithmetic"} /></label>
        <div className="form-actions"><Link className="button secondary" href="/studio/games">Cancel</Link><button className="button primary" type="submit">Create draft game →</button></div>
      </form>
    </main>
  );
}
