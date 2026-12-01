import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function MyLearningPage() {
 const supabase = await createClient();
 const { data: { user } } = await supabase.auth.getUser();
 if (!user) redirect("/login");
 const admin = createAdminClient();
 const { data: enrollments } = await admin.from("learning_path_enrollments")
  .select("id,path_id,status,enrolled_at,completed_at,learning_paths(id,slug,title,description,topic,level,status)")
  .eq("player_id",user.id).order("enrolled_at",{ascending:false}).limit(100);
 const rows = enrollments || [];
 const ids = rows.map((row) => row.id);
 const { data: completions } = ids.length
  ? await admin.from("learning_step_completions").select("enrollment_id,step_id").in("enrollment_id",ids)
  : { data: [] as {enrollment_id:string;step_id:string}[] };
 const completedByEnrollment = new Map<string,number>();
 for (const item of completions || []) completedByEnrollment.set(item.enrollment_id,(completedByEnrollment.get(item.enrollment_id)||0)+1);
 const pathIds = rows.map((row) => row.path_id);
 const { data: allSteps } = pathIds.length
  ? await admin.from("learning_path_steps").select("path_id").in("path_id",pathIds)
  : { data: [] as {path_id:string}[] };
 const totalByPath = new Map<string,number>();
 for (const item of allSteps || []) totalByPath.set(item.path_id,(totalByPath.get(item.path_id)||0)+1);

 return <main className="site-shell learn-shell">
  <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/loyalty">LOYALTY</Link></nav><Link className="sign-in" href="/learn">EXPLORE PATHS</Link></header>
  <section className="studio-heading learn-heading"><p className="eyebrow">PLAYER PROFILE · LEARNING</p><h1>My learning <span className="mint">journey.</span></h1><p className="muted-copy">Pick up where you left off. Your progress is based on validated game sessions.</p></section>
  <section className="my-learning-list">
   {rows.length ? rows.map((row) => {
    const path = Array.isArray(row.learning_paths) ? row.learning_paths[0] : row.learning_paths;
    if (!path || path.status!=="published") return null;
    const total = totalByPath.get(row.path_id)||0;
    const done = completedByEnrollment.get(row.id)||0;
    const percent = total ? Math.min(100,Math.round(done/total*100)) : 0;
    return <article className="my-learning-card" key={row.id}>
     <div className="my-learning-card-top"><div><span className="learn-level">{path.topic} · {path.level.replace("-"," ")}</span><h2>{path.title}</h2></div><span className={"status-pill "+(row.status==="completed"?"status-published":"status-draft")}>{row.status}</span></div>
     <p>{path.description}</p>
     <div className="learn-progress-label"><span>{done} of {total} steps</span><strong>{percent}%</strong></div><div className="learn-progress-track"><span style={{width:percent+"%"}} /></div>
     <Link className="button secondary" href={"/learn/"+path.slug}>{row.status==="completed"?"Review path":"Continue learning"} →</Link>
    </article>;
   }) : <section className="learn-empty"><span className="arena-mark">K1</span><h2>Your learning journey starts here.</h2><p>Enroll in a learning path to track your progress across curated games.</p><Link className="button primary" href="/learn">Explore learning paths →</Link></section>}
  </section>
 </main>;
}
