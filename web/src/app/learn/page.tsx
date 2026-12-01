import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type PathRow = {
 id: string; slug: string; title: string; description: string;
 topic: string; level: string; created_at: string;
};

export default async function LearnPage() {
 const admin = createAdminClient();
 const { data } = await admin.from("learning_paths")
  .select("id,slug,title,description,topic,level,created_at")
  .eq("status","published").order("created_at",{ascending:false}).limit(60);
 const paths = (data || []) as PathRow[];
 const pathIds = paths.map((path) => path.id);
 const { data: steps } = pathIds.length
  ? await admin.from("learning_path_steps").select("path_id").in("path_id",pathIds)
  : { data: [] as {path_id:string}[] };
 const stepCounts = new Map<string,number>();
 for (const step of steps || []) stepCounts.set(step.path_id,(stepCounts.get(step.path_id)||0)+1);

 return <main className="site-shell learn-shell">
  <header className="topbar">
   <Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
   <nav aria-label="Learning navigation"><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/arena">ARENA</Link><Link href="/kinship">KINSHIP</Link><Link href="/loyalty">LOYALTY</Link></nav>
   <Link className="sign-in" href="/learn/me">MY LEARNING</Link>
  </header>
  <section className="studio-heading learn-heading">
   <p className="eyebrow">K1 KNOW · CURATED CURRICULUM</p>
   <h1>Learn by <span className="mint">playing.</span></h1>
   <p className="muted-copy">Follow structured paths, practice with curated games and track your progress one step at a time.</p>
   <div className="learn-hero-links"><Link className="button primary" href="/learn/me">View my learning →</Link><Link className="button secondary" href="/games">Explore all games</Link></div>
  </section>
  {paths.length ? <section className="learn-path-grid">
   {paths.map((path) => <Link className="learn-path-card" href={"/learn/"+path.slug} key={path.id}>
    <div className="learn-path-art"><span>{path.topic.toUpperCase()}</span><strong>{path.title.slice(0,1).toUpperCase()}</strong><small>{stepCounts.get(path.id)||0} STEPS</small></div>
    <div className="learn-path-content"><div className="learn-path-meta"><span>{path.topic}</span><span>{path.level.replace("-"," ")}</span></div><h2>{path.title}</h2><p>{path.description}</p><span className="learn-path-cta">Explore path <b>→</b></span></div>
   </Link>)}
  </section> : <section className="learn-empty"><span className="arena-mark">K1</span><h2>Curriculum is being prepared.</h2><p>Published learning paths will appear here. You can still explore and play the curated game catalog.</p><Link className="button primary" href="/games">Browse games →</Link></section>}
 </main>;
}
