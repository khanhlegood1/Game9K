import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createLaunchpadProgram,createLaunchpadMilestone,publishLaunchpadProgram,reviewLaunchpadContribution } from "./actions";
import "../curriculum/admin-curriculum.css";
import "../../kinship/kinship.css";
import "./launchpad-admin.css";

export const dynamic="force-dynamic";
type Program={id:string;slug:string;title:string;summary:string;status:string;starts_at:string;ends_at:string};
type Milestone={id:string;program_id:string;title:string;status:string};
type Version={id:string;game_id:string;version_number:number};
type Game={id:string;title:string;slug:string};
type Contribution={id:string;milestone_id:string;player_id:string;evidence_url:string;note:string;submitted_at:string};
export default async function AdminLaunchpadPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
 const params=await searchParams;
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(!roles?.some((r)=>r.role==="admin"))redirect("/studio?error=admin-required");
 const admin=createAdminClient();
 const [{data:programData},{data:versionData},{data:contributionData}]=await Promise.all([
  admin.from("launchpad_programs").select("id,slug,title,summary,status,starts_at,ends_at").order("created_at",{ascending:false}).limit(100),
  admin.from("game_versions").select("id,game_id,version_number").in("status",["published","superseded"]).order("created_at",{ascending:false}).limit(200),
  admin.from("launchpad_contributions").select("id,milestone_id,player_id,evidence_url,note,submitted_at").eq("status","submitted").order("submitted_at",{ascending:true}).limit(100)
 ]);
 const programs=(programData||[]) as Program[];
 const versions=(versionData||[]) as Version[];
 const contributions=(contributionData||[]) as Contribution[];
 const [{data:milestoneData},{data:gameData}]=await Promise.all([
  programs.length?admin.from("launchpad_milestones").select("id,program_id,title,status").in("program_id",programs.map((p)=>p.id)):{data:[] as Milestone[]},
  versions.length?admin.from("games").select("id,title,slug").in("id",[...new Set(versions.map((v)=>v.game_id))]):{data:[] as Game[]}
 ]);
 const milestones=(milestoneData||[]) as Milestone[];
 const games=(gameData||[]) as Game[];
 const gameMap=new Map(games.map((g)=>[g.id,g]));
 const milestoneMap=new Map(milestones.map((m)=>[m.id,m]));
 return <main className="site-shell admin-curriculum-shell">
  <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/studio">STUDIO</Link><Link href="/admin/curriculum">CURRICULUM</Link><Link href="/launchpad">LAUNCHPAD</Link></nav><span className="admin-top-label">ADMIN · LAUNCHPAD</span></header>
  <section className="studio-heading"><p className="eyebrow">K4 LAUNCHPAD · PROGRAM OPERATIONS</p><h1>Launchpad <span className="mint">Studio.</span></h1><p className="muted-copy">Create scoped programs, anchor each milestone to an exact published game version, and review submitted evidence.</p><div className="studio-actions"><Link className="button secondary" href="/launchpad">View public Launchpad</Link></div></section>
  {params.error&&<p className="notice error">Action failed: {params.error}. Check fields, status and permissions.</p>}
  {(params.saved||params.published||params.reviewed)&&<p className="notice success">Launchpad records updated successfully.</p>}
  <section className="launchpad-admin-grid">
   <div className="kinship-panel"><p className="eyebrow">NEW PROGRAM</p><h2>Create a program</h2><form action={createLaunchpadProgram} className="studio-form">
    <label>Program title<input name="title" required minLength={3} maxLength={120} placeholder="Creator Growth Round 01"/></label>
    <label>URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="creator-growth-round-01"/></label>
    <label>Summary<textarea name="summary" required minLength={20} maxLength={1200} rows={3}/></label>
    <div className="form-grid"><label>Starts at<input type="datetime-local" name="starts_at" required/></label><label>Ends at<input type="datetime-local" name="ends_at" required/></label></div>
    <button className="button primary" type="submit">Save draft program</button>
   </form></div>
   <div className="kinship-panel"><p className="eyebrow">MILESTONE RULES</p><h2>Version-specific scope</h2><ul><li>Every milestone references one immutable game version.</li><li>Only published or superseded versions of published games are eligible.</li><li>Submissions require an HTTPS evidence link and written explanation.</li><li>Admins accept or reject evidence; no automatic payout or token balance.</li></ul></div>
  </section>
  <section className="admin-path-list"><div className="admin-list-heading"><h2>Programs</h2><span>{programs.length} records</span></div>
   {programs.length?programs.map((p)=><article className="admin-launchpad-program" key={p.id}>
    <div className="admin-launchpad-row"><div><span className="admin-path-meta">/{p.slug}</span><h3>{p.title}</h3><small>{milestones.filter((m)=>m.program_id===p.id).length} milestones · {new Date(p.starts_at).toLocaleDateString()} – {new Date(p.ends_at).toLocaleDateString()}</small></div><div className="admin-path-row-end"><span className={"status-pill status-"+p.status}>{p.status}</span>{p.status==="draft"?<form action={publishLaunchpadProgram}><input type="hidden" name="program_id" value={p.id}/><button className="button primary" type="submit">Publish</button></form>:null}</div></div>
    {p.status!=="completed"&&p.status!=="cancelled"?<details className="launchpad-admin-milestone"><summary>＋ Add milestone</summary><form action={createLaunchpadMilestone} className="studio-form"><input type="hidden" name="program_id" value={p.id}/>
     <div className="form-grid"><label>Milestone title<input name="title" required minLength={3} maxLength={120}/></label><label>Slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*"/></label></div>
     <label>Description<textarea name="description" required minLength={10} maxLength={1200} rows={2}/></label>
     <label>Deliverables<textarea name="deliverables" required minLength={10} maxLength={1200} rows={2}/></label>
     <label>Exact game version<select name="game_version_id" required defaultValue=""><option value="" disabled>Select published version</option>{versions.map((v)=><option key={v.id} value={v.id}>{gameMap.get(v.game_id)?.title||"Game"} · v{v.version_number} · {v.id.slice(0,8)}</option>)}</select></label>
     <div className="form-grid"><label>Starts at<input type="datetime-local" name="starts_at" required/></label><label>Ends at<input type="datetime-local" name="ends_at" required/></label></div>
     <button className="button primary" type="submit">Save milestone</button>
    </form></details>:null}
   </article>):<div className="admin-no-steps">No Launchpad programs yet.</div>}
  </section>
  <section className="admin-path-list"><div className="admin-list-heading"><h2>Evidence awaiting review</h2><span>{contributions.length} submissions</span></div>
   {contributions.length?contributions.map((c)=><article className="admin-launchpad-submission" key={c.id}><div><span className="admin-path-meta">{milestoneMap.get(c.milestone_id)?.title||"Milestone"} · {new Date(c.submitted_at).toLocaleString()}</span><p>{c.note}</p><a href={c.evidence_url} target="_blank" rel="noreferrer">Open evidence ↗</a><small>Player {c.player_id.slice(0,8)}…</small></div><form action={reviewLaunchpadContribution} className="launchpad-review-form"><input type="hidden" name="contribution_id" value={c.id}/><textarea name="review_note" rows={2} maxLength={500} placeholder="Optional review note"/><div><button className="button primary" name="decision" value="accepted" type="submit">Accept</button><button className="button secondary" name="decision" value="rejected" type="submit">Reject</button></div></form></article>):<div className="admin-no-steps">No evidence submissions awaiting review.</div>}
  </section>
 </main>;
}
