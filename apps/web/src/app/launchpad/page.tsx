import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { submitLaunchpadContribution } from "./actions";
import "./launchpad.css";

export const dynamic="force-dynamic";
type Program={id:string;slug:string;title:string;summary:string;starts_at:string;ends_at:string};
type Milestone={id:string;program_id:string;slug:string;title:string;description:string;deliverables:string;game_version_id:string;status:string;starts_at:string;ends_at:string};
type Version={id:string;game_id:string;version_number:number};
type Game={id:string;title:string;slug:string};

export default async function LaunchpadPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
 const params=await searchParams;
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 const {data:roles}=user?await supabase.from("user_roles").select("role").eq("user_id",user.id):{data:[]};
 const canSubmit=Boolean(roles?.some((role)=>role.role==="player"));
 const admin=createAdminClient();
 const {data:serverNow}=await admin.rpc("launchpad_server_time");
 const now=Date.parse(String(serverNow||""));
 const {data:programData}=await admin.from("launchpad_programs")
  .select("id,slug,title,summary,starts_at,ends_at").eq("status","published")
  .order("starts_at",{ascending:false}).limit(50);
 const programs=(programData||[]) as Program[];
 const programIds=programs.map((p)=>p.id);
 const {data:milestoneData}=programIds.length
  ?await admin.from("launchpad_milestones").select("id,program_id,slug,title,description,deliverables,game_version_id,status,starts_at,ends_at")
   .in("program_id",programIds).in("status",["open","closed","completed"]).order("starts_at",{ascending:true})
  :{data:[] as Milestone[]};
 const milestones=(milestoneData||[]) as Milestone[];
 const versionIds=[...new Set(milestones.map((m)=>m.game_version_id))];
 const {data:versionData}=versionIds.length
  ?await admin.from("game_versions").select("id,game_id,version_number").in("id",versionIds)
  :{data:[] as Version[]};
 const versions=(versionData||[]) as Version[];
 const gameIds=[...new Set(versions.map((v)=>v.game_id))];
 const {data:gameData}=gameIds.length
  ?await admin.from("games").select("id,title,slug").in("id",gameIds)
  :{data:[] as Game[]};
 const games=(gameData||[]) as Game[];
 const versionMap=new Map(versions.map((v)=>[v.id,v]));
 const gameMap=new Map(games.map((g)=>[g.id,g]));
 const {data:mineData}=user&&milestones.length
  ?await admin.from("launchpad_contributions").select("milestone_id,status").eq("player_id",user.id).in("milestone_id",milestones.map((m)=>m.id))
  :{data:[] as {milestone_id:string;status:string}[]};
 const mine=new Map((mineData||[]).map((c)=>[c.milestone_id,c.status]));
 const openCount=milestones.filter((m)=>m.status==="open"&&new Date(m.starts_at).getTime()<=now&&new Date(m.ends_at).getTime()>=now).length;
 return <main className="site-shell launchpad-shell">
  <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/kinship">KINSHIP</Link><Link href="/showcase">KREATE</Link><Link href="/launchpad">LAUNCHPAD</Link></nav><Link className="sign-in" href="/studio">STUDIO</Link></header>
  <section className="studio-heading launchpad-heading"><p className="eyebrow">K4 LAUNCHPAD · BUILD IN MILESTONES</p><h1>Make progress <span className="mint">visible.</span></h1><p className="muted-copy">Join scoped challenges tied to an exact published game version. Submit evidence, receive a review, and build a transparent contribution record.</p><div className="launchpad-stats"><span><strong>{programs.length}</strong> programs</span><span><strong>{milestones.length}</strong> milestones</span><span><strong>{openCount}</strong> accepting submissions</span></div></section>
  {params.error&&<p className="launchpad-notice error">{params.error==="already-submitted"?"You have already submitted evidence for this milestone.":"Submission failed. Check that the milestone is open and all fields are valid."}</p>}
  {params.submitted&&<p className="launchpad-notice success">Evidence submitted. It is now waiting for review.</p>}
  {programs.length?programs.map((program)=><section className="launchpad-program" key={program.id}>
   <div className="launchpad-program-heading"><div><p className="eyebrow">PROGRAM · /{program.slug}</p><h2>{program.title}</h2><p>{program.summary}</p></div><span className="launchpad-date">{new Date(program.starts_at).toLocaleDateString()} – {new Date(program.ends_at).toLocaleDateString()}</span></div>
   <div className="launchpad-milestone-grid">{milestones.filter((m)=>m.program_id===program.id).map((m)=>{
    const version=versionMap.get(m.game_version_id);const game=version?gameMap.get(version.game_id):undefined;
    const opens=new Date(m.starts_at).getTime();const closes=new Date(m.ends_at).getTime();const active=m.status==="open"&&now>=opens&&now<=closes;
    const prior=mine.get(m.id);
    return <article className="launchpad-milestone-card" key={m.id}>
     <div className="launchpad-card-meta"><span className={"status-pill status-"+(active?"published":m.status==="completed"?"published":"in-review")}>{active?"Open":m.status}</span><span>{game?.title||"Game"} · v{version?.version_number??"—"}</span></div>
     <h3>{m.title}</h3><p>{m.description}</p><div className="launchpad-deliverables"><b>DELIVERABLES</b><p>{m.deliverables}</p></div>
     <div className="launchpad-card-footer"><span>{new Date(m.starts_at).toLocaleDateString()} – {new Date(m.ends_at).toLocaleDateString()}</span><Link href={game?"/games/"+game.slug:"/games"}>View game →</Link></div>
     {prior?<p className="launchpad-submitted-state">Your submission: <strong>{prior}</strong></p>:active&&canSubmit?<form action={submitLaunchpadContribution} className="launchpad-submit-form"><input type="hidden" name="milestone_id" value={m.id}/><label>Evidence URL<input type="url" name="evidence_url" required pattern="https://.*" maxLength={2048} placeholder="https://..." /></label><label>What did you deliver?<textarea name="note" required minLength={10} maxLength={1200} rows={3} placeholder="Describe your contribution and how it meets the milestone."/></label><button className="button primary" type="submit">Submit evidence</button></form>:active&&!user?<p className="launchpad-login-prompt"><Link href="/login">Sign in</Link> to submit evidence.</p>:active?<p className="launchpad-login-prompt">A player account is required to submit evidence.</p>:null}
    </article>;
   })}</div>
  </section>):<section className="launchpad-empty"><span className="arena-mark">K4</span><h2>No published programs yet.</h2><p>Launchpad programs and milestones will appear here when the GAME9K team publishes them.</p></section>}
  <p className="launchpad-footnote">Launchpad currently records evidence submissions and administrative reviews only. It does not hold funds, promise financial returns, distribute tokens, or automatically grant rewards.</p>
 </main>;
}
