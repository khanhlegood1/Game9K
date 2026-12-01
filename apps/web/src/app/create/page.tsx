import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveProject,publishProject,archiveProject } from "./actions";
import "./create.css";
export const dynamic="force-dynamic";
type Objective={id:string;title:string};
type Project={id:string;slug:string;title:string;summary:string;status:string;project_url:string};
export default async function CreatePage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
 const params=await searchParams;const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(!roles?.some((r)=>r.role==="player")) redirect("/studio?error=player-required");
 const admin=createAdminClient();
 const [{data:objectives},{data:memberships},{data:projects}]=await Promise.all([
  admin.from("knowledge_nodes").select("id,title").eq("node_type","objective").eq("status","published").order("title").limit(300),
  admin.from("learning_circle_members").select("circle_id,learning_circles(id,title,status)").eq("player_id",user.id),
  admin.from("creator_projects").select("id,slug,title,summary,status,project_url").eq("owner_id",user.id).neq("status","archived").order("updated_at",{ascending:false}).limit(50)
 ]);
 const objectiveRows=(objectives||[]) as Objective[];const projectRows=(projects||[]) as Project[];
 type CircleOption={id:string;title:string;status:string};
 const membershipRows=(memberships||[]) as unknown as {learning_circles:CircleOption|CircleOption[]|null}[];
 const circles=membershipRows.flatMap((m)=>Array.isArray(m.learning_circles)?m.learning_circles:(m.learning_circles?[m.learning_circles]:[])).filter((circle)=>circle.status==="active");
 return <main className="site-shell create-shell">
 <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/kinship">KINSHIP</Link><Link href="/showcase">SHOWCASE</Link></nav><Link className="sign-in" href="/studio">STUDIO</Link></header>
 <section className="studio-heading create-heading"><p className="eyebrow">K3 KREATE · BUILD A PORTFOLIO</p><h1>Make learning <span className="mint">visible.</span></h1><p className="muted-copy">Turn a learning objective into a project others can explore, understand and review.</p><Link className="button secondary" href="/showcase">Explore Showcase →</Link></section>
 {params.error&&<p className="create-notice error">Action failed ({params.error}). Check the fields and try again.</p>}
 {(params.saved||params.published||params.archived)&&<p className="create-notice">Project status updated.</p>}
 <section className="create-layout"><div className="create-panel"><p className="eyebrow">NEW PROJECT</p><h2>Project brief</h2>
 {objectiveRows.length?<form action={saveProject} className="create-form">
 <label>Project title<input name="title" required minLength={3} maxLength={120} placeholder="Build a fraction puzzle"/></label>
 <label>Project URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} placeholder="fraction-puzzle"/></label>
 <label>What did you create?<textarea name="summary" required minLength={20} maxLength={1200} rows={4} placeholder="Describe the problem, approach and what someone can try."/></label>
 <label>Live demo URL<input name="project_url" type="url" required pattern="https://.*" placeholder="https://example.com/demo"/></label>
 <label>Repository URL (optional)<input name="repository_url" type="url" pattern="https://.*" placeholder="https://github.com/you/project"/></label>
 <label>Linked K1 learning objective<select name="objective_id" required defaultValue=""><option value="" disabled>Select a published objective</option>{objectiveRows.map((o)=><option value={o.id} key={o.id}>{o.title}</option>)}</select></label>
 <label>Learning circle (optional)<select name="circle_id" defaultValue=""><option value="">No circle</option>{circles.map((c)=><option value={c.id} key={c.id}>{c.title}</option>)}</select></label>
 <label className="create-check"><input type="checkbox" name="feedback_enabled" defaultChecked/> Allow structured peer feedback</label>
 <button className="button primary" type="submit">Save project draft</button></form>:<div className="create-empty"><h3>No published objectives yet.</h3><p>An admin must publish K1 measurable objectives before projects can be linked.</p><Link href="/learn">Explore learning →</Link></div>}
 </div><aside className="create-panel create-guidance"><span className="create-icon">K3</span><p className="eyebrow">CREATOR PRINCIPLES</p><h2>Show the work, not just the score.</h2><ul><li>Each project maps to one published K1 objective.</li><li>Circle association is optional and requires membership.</li><li>Only HTTPS links are accepted; third-party content is not embedded.</li><li>Feedback is structured and limited to one entry per reviewer.</li><li>Publishing makes the project public in Showcase.</li></ul></aside></section>
 <section className="create-projects"><div className="create-section-title"><div><p className="eyebrow">YOUR WORK</p><h2>Project drafts and releases</h2></div><span>{projectRows.length} projects</span></div>
 {projectRows.length?<div className="create-project-grid">{projectRows.map((p)=><article className="create-project-card" key={p.id}><div className="create-project-meta"><span>{p.status}</span></div><h3>{p.title}</h3><p>{p.summary}</p><a href={p.project_url} target="_blank" rel="noopener noreferrer">Open demo ↗</a>{p.status==="published"?<Link href={"/showcase/"+p.slug}>View Showcase page →</Link>:<><form action={publishProject}><input type="hidden" name="project_id" value={p.id}/><button className="button primary" type="submit">Publish project</button></form><form action={archiveProject}><input type="hidden" name="project_id" value={p.id}/><button className="create-archive" type="submit">Archive</button></form></>}</article>)}</div>:<div className="create-empty">Your portfolio is empty. Save your first project draft above.</div>}
 </section></main>;
}