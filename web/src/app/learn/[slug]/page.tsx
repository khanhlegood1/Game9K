import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import EnrollButton from "../EnrollButton";

export const dynamic = "force-dynamic";

export default async function LearningPathPage({ params }: { params: Promise<{ slug: string }> }) {
 const { slug } = await params;
 if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) notFound();
 const admin = createAdminClient();
 const { data: path } = await admin.from("learning_paths")
  .select("id,slug,title,description,topic,level").eq("slug",slug).eq("status","published").maybeSingle();
 if (!path) notFound();
 const { data: steps } = await admin.from("learning_path_steps")
  .select("id,step_order,title,objective,minimum_active_seconds,game_id,games(id,slug,title,short_description,status,published_version_id)")
  .eq("path_id",path.id).order("step_order",{ascending:true});
 const validSteps = (steps || []).filter((step) => {
  const game = Array.isArray(step.games) ? step.games[0] : step.games;
  return Boolean(game && game.status === "published" && game.published_version_id);
 });
 const supabase = await createClient();
 const { data: { user } } = await supabase.auth.getUser();
 let enrollment: {id:string;status:string;completed_at:string|null}|null = null;
 let completedIds = new Set<string>();
 if (user) {
  const { data } = await admin.from("learning_path_enrollments").select("id,status,completed_at")
   .eq("path_id",path.id).eq("player_id",user.id).maybeSingle();
  enrollment = data;
  if (enrollment) {
   const { data: completions } = await admin.from("learning_step_completions").select("step_id")
    .eq("enrollment_id",enrollment.id);
   completedIds = new Set((completions || []).map((item) => item.step_id));
  }
 }

 return <main className="site-shell learn-shell">
  <header className="topbar"><Link className="brand" href="/learn"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/learn/me">MY LEARNING</Link></nav><Link className="sign-in" href="/learn/me">DASHBOARD</Link></header>
  <section className="learn-path-hero">
   <p className="eyebrow">CURRICULUM PATH · {path.topic.toUpperCase()}</p>
   <div className="learn-path-heading"><div><span className="learn-level">{path.level.replace("-"," ")}</span><h1>{path.title}</h1><p>{path.description}</p></div><div className="learn-path-count"><strong>{validSteps.length.toString().padStart(2,"0")}</strong><span>LEARNING STEPS</span></div></div>
   {user ? <EnrollButton pathId={path.id} enrolled={Boolean(enrollment)} /> : <Link className="button primary" href="/login">Sign in to start this path →</Link>}
   {enrollment?.status==="completed" ? <p className="learn-complete-banner">✓ Path completed — every curriculum step has a qualifying play session.</p> : null}
  </section>
  <section className="learn-steps-section"><div className="learn-section-title"><div><p className="eyebrow">THE CURRICULUM</p><h2>Your learning journey</h2></div><span>{completedIds.size} / {validSteps.length} completed</span></div>
   <div className="learn-step-list">
    {validSteps.map((step,index) => {
     const game = Array.isArray(step.games) ? step.games[0] : step.games;
     const complete = completedIds.has(step.id);
     return <article className={"learn-step-card"+(complete?" is-complete":"")} key={step.id}>
      <div className="learn-step-number">{complete?"✓":String(index+1).padStart(2,"0")}</div>
      <div className="learn-step-copy"><div className="learn-step-meta"><span>STEP {index+1}</span><span>{Math.ceil(step.minimum_active_seconds/60)} MIN VALIDATED PLAY</span></div><h3>{step.title}</h3><p>{step.objective}</p><small>Game: {game.title}</small></div>
      <Link className="button secondary learn-step-action" href={"/games/"+game.slug+"/play"}>{complete?"Play again":"Play game"} →</Link>
     </article>;
    })}
   </div>
   {!validSteps.length ? <p className="notice">This curriculum currently has no playable published steps.</p> : null}
  </section>
 </main>;
}
