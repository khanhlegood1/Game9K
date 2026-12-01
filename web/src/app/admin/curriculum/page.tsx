import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic="force-dynamic";

export default async function AdminCurriculumPage() {
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(!roles?.some((item)=>item.role==="admin"))redirect("/studio?error=admin-required");
 const admin=createAdminClient();
 const [{data:paths},{data:games}]=await Promise.all([
  admin.from("learning_paths").select("id,slug,title,topic,level,status,updated_at").order("updated_at",{ascending:false}).limit(100),
  admin.from("games").select("id").eq("status","published").not("published_version_id","is",null)
 ]);
 const pathIds=(paths||[]).map((path)=>path.id);
 const {data:steps}=pathIds.length?await admin.from("learning_path_steps").select("path_id").in("path_id",pathIds):{data:[] as {path_id:string}[]};
 const counts=new Map<string,number>();
 for(const step of steps||[])counts.set(step.path_id,(counts.get(step.path_id)||0)+1);
 return <main className="site-shell admin-curriculum-shell">
  <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/studio">STUDIO</Link><Link href="/learn">LEARN</Link></nav><span className="admin-top-label">ADMIN · CURRICULUM</span></header>
  <section className="studio-heading"><p className="eyebrow">K1 KNOW · CONTENT OPERATIONS</p><h1>Curriculum <span className="mint">Studio.</span></h1><p className="muted-copy">Create structured learning paths, connect published games to objectives, and review each curriculum before publishing.</p><div className="studio-actions"><Link className="button primary" href="/admin/curriculum/new">＋ Create learning path</Link><Link className="button secondary" href="/learn">View public LEARN</Link></div></section>
  <section className="admin-curriculum-stats"><div><span>LEARNING PATHS</span><strong>{paths?.length||0}</strong></div><div><span>PUBLISHED GAMES AVAILABLE</span><strong>{games?.length||0}</strong></div><div><span>PUBLISHED PATHS</span><strong>{(paths||[]).filter((path)=>path.status==="published").length}</strong></div></section>
  <section className="admin-path-list"><div className="admin-list-heading"><h2>All learning paths</h2><span>{paths?.length||0} records</span></div>
   {paths?.length?paths.map((path)=><Link className="admin-path-row" href={"/admin/curriculum/"+path.id} key={path.id}><div><span className="admin-path-meta">{path.topic} · {path.level.replace("-"," ")}</span><h3>{path.title}</h3><small>/{path.slug} · {counts.get(path.id)||0} steps</small></div><div className="admin-path-row-end"><span className={"status-pill status-"+path.status}>{path.status}</span><span>→</span></div></Link>):<div className="admin-no-steps">No curriculum yet. Create your first learning path.</div>}
  </section>
 </main>;
}
