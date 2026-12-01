import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import CurriculumEditor from "../CurriculumEditor";
import { publishLearningPath } from "../actions";

export const dynamic="force-dynamic";

export default async function EditCurriculumPage({params,searchParams}:{params:Promise<{pathId:string}>;searchParams:Promise<{error?:string;saved?:string;published?:string}>}) {
 const {pathId}=await params;
 const query=await searchParams;
 if(!/^[0-9a-f-]{36}$/i.test(pathId))notFound();
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(!roles?.some((item)=>item.role==="admin"))redirect("/studio?error=admin-required");
 const admin=createAdminClient();
 const [{data:path},{data:games},{data:steps}]=await Promise.all([
  admin.from("learning_paths").select("id,slug,title,description,topic,level,status").eq("id",pathId).maybeSingle(),
  admin.from("games").select("id,title,slug,category").eq("status","published").not("published_version_id","is",null).order("title").limit(500),
  admin.from("learning_path_steps").select("game_id,title,objective,minimum_active_seconds").eq("path_id",pathId).order("step_order")
 ]);
 if(!path)notFound();
 const stepItems=(steps||[]).map((step)=>({game_id:step.game_id,title:step.title,objective:step.objective,minimum_active_seconds:step.minimum_active_seconds}));
 const gameMap=new Map((games||[]).map((game)=>[game.id,game]));
 const stepWarnings=stepItems.filter((step)=>!gameMap.has(step.game_id)).length;
 return <main className="site-shell admin-curriculum-shell">
  <header className="topbar"><Link className="brand" href="/admin/curriculum"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/admin/curriculum">← All paths</Link></header>
  <section className="studio-heading"><p className="eyebrow">CURRICULUM · {path.status.toUpperCase()}</p><h1>{path.title}</h1><p className="muted-copy">/{path.slug} · Manage ordered game steps and publication.</p></section>
  {query.saved?<p className="notice success">Draft saved successfully.</p>:null}
  {query.published?<p className="notice success">Learning path published.</p>:null}
  {query.error?<p className="notice error">Could not complete this action ({query.error}). Check slug uniqueness, step details and published game status.</p>:null}
  {path.status==="draft"?<><CurriculumEditor path={path} games={games||[]} steps={stepItems.filter((step)=>gameMap.has(step.game_id))}/>{stepWarnings?<p className="notice">Some previously linked games are no longer published. Replace those steps before saving.</p>:null}
   <section className="admin-publish-panel"><div><p className="eyebrow">PUBLICATION GATE</p><h2>Ready to publish?</h2><p>Publishing makes this path visible on LEARN. Every step must link to a currently published game. Published paths become immutable.</p></div><form action={publishLearningPath}><input type="hidden" name="path_id" value={path.id}/><button className="button primary" type="submit" disabled={!stepItems.length||stepWarnings>0}>Publish learning path →</button></form></section>
  </>:<section className="admin-published-panel"><span className="status-pill status-published">PUBLISHED · READ ONLY</span><h2>This curriculum is live.</h2><p>Published curriculum is immutable so learner progress remains tied to a stable sequence. Create a new draft if you need a revised version.</p><Link className="button primary" href={"/learn/"+path.slug}>View public path →</Link></section>}
 </main>;
}
