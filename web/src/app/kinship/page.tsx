import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createCircle,joinCircle,leaveCircle,createCircleChallenge } from "./actions";
import "./kinship.css";
export const dynamic="force-dynamic";
type SearchParams=Promise<Record<string,string|undefined>>;
type Circle={id:string;slug:string;title:string;description:string;topic:string;owner_id:string;max_members:number;created_at:string};
type Challenge={id:string;circle_id:string;title:string;description:string;target_completed_steps:number;ends_at:string;status:string};
export default async function KinshipPage({searchParams}:{searchParams:SearchParams}) {
 const params=await searchParams;
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(!roles?.some((r)=>r.role==="player")) redirect("/studio?error=player-required");
 const admin=createAdminClient();
 const [{data:circles},{data:memberships},{data:challenges}]=await Promise.all([
  admin.from("learning_circles").select("id,slug,title,description,topic,owner_id,max_members,created_at").eq("status","active").order("created_at",{ascending:false}).limit(100),
  admin.from("learning_circle_members").select("circle_id,member_role").eq("player_id",user.id),
  admin.from("learning_circle_challenges").select("id,circle_id,title,description,target_completed_steps,ends_at,status").in("status",["active","completed"]).order("created_at",{ascending:false}).limit(100)
 ]);
 const circleRows=(circles||[]) as Circle[];
 const challengeRows=(challenges||[]) as Challenge[];
 const membershipMap=new Map((memberships||[]).map((m)=>[m.circle_id,m.member_role]));
 const joinedIds=[...(membershipMap.keys())];
 const joinedCircles=circleRows.filter((c)=>membershipMap.has(c.id));
 const circleIds=joinedCircles.map((c)=>c.id);
 const {data:counts}=circleRows.length?await admin.from("learning_circle_members").select("circle_id").in("circle_id",circleRows.map((c)=>c.id)):{data:[] as {circle_id:string}[]};
 const memberCounts=new Map<string,number>();
 for(const m of counts||[])memberCounts.set(m.circle_id,(memberCounts.get(m.circle_id)||0)+1);
 const visibleChallenges=challengeRows.filter((c)=>membershipMap.has(c.circle_id));
 const challengeIds=visibleChallenges.map((c)=>c.id);
 const {data:progress}=challengeIds.length?await admin.from("learning_circle_challenge_progress").select("challenge_id,player_id,completed_steps").in("challenge_id",challengeIds):{data:[] as {challenge_id:string;player_id:string;completed_steps:number}[]};
 const progressRows=progress||[];
 const totalFor=(id:string)=>progressRows.filter((p)=>p.challenge_id===id).reduce((sum,p)=>sum+p.completed_steps,0);
 const mineFor=(id:string)=>progressRows.find((p)=>p.challenge_id===id&&p.player_id===user.id)?.completed_steps||0;
 const owned=joinedCircles.filter((c)=>membershipMap.get(c.id)==="owner");
 return <main className="site-shell kinship-shell">
  <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/kinship">KINSHIP</Link><Link href="/loyalty">LOYALTY</Link></nav><Link className="sign-in" href="/studio">STUDIO</Link></header>
  <section className="studio-heading kinship-heading"><p className="eyebrow">K2 KINSHIP · LEARN TOGETHER</p><h1>Better together<span className="mint">.</span></h1><p className="muted-copy">Join a learning circle, practice through curated paths, and contribute to shared challenges. Progress comes from verified curriculum completions—not self-reported scores.</p><div className="kinship-hero-stats"><span><strong>{circleRows.length}</strong> open circles</span><span><strong>{joinedCircles.length}</strong> your circles</span><span><strong>{visibleChallenges.length}</strong> team challenges</span></div></section>
  {params.error&&<p className="kinship-notice error">Action failed: {params.error}. Check your membership, permissions, and required fields.</p>}
  {(params.created||params.joined||params.left||params.challenge)&&<p className="kinship-notice">Your learning community has been updated.</p>}
  <section className="kinship-create-grid">
   <div className="kinship-panel"><p className="eyebrow">START A COMMUNITY</p><h2>Create a learning circle</h2><form action={createCircle} className="kinship-form"><label>Circle name<input name="title" required minLength={3} maxLength={100} placeholder="e.g. Daily Math Explorers"/></label><label>URL slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="daily-math-explorers"/></label><label>Topic<input name="topic" required minLength={2} maxLength={80} placeholder="Mathematics"/></label><label>Description<textarea name="description" required minLength={10} maxLength={1000} rows={3} placeholder="What will this group learn together?"/></label><label>Member capacity<select name="max_members" defaultValue="20"><option value="5">5 members</option><option value="10">10 members</option><option value="20">20 members</option><option value="30">30 members</option><option value="50">50 members</option></select></label><button className="button primary" type="submit">Create circle</button></form></div>
   <div className="kinship-panel kinship-guidance"><span className="kinship-icon">K2</span><p className="eyebrow">COMMUNITY PRINCIPLES</p><h2>Learn together, fairly.</h2><ul><li>Circles are public and have a fixed member limit.</li><li>Team challenges count completed curriculum steps verified by GAME9K.</li><li>Individual activity is not exposed in public discovery.</li><li>Messaging and public member directories are not part of this release.</li></ul><Link href="/learn" className="kinship-inline-link">Explore learning paths →</Link></div>
  </section>
  <section className="kinship-section"><div className="kinship-section-heading"><div><p className="eyebrow">DISCOVER</p><h2>Learning circles</h2></div><span>{circleRows.length} communities</span></div>
   {circleRows.length?<div className="kinship-circle-grid">{circleRows.map((c)=><article className="kinship-circle-card" key={c.id}><div className="kinship-card-top"><span>{c.topic}</span><span>{memberCounts.get(c.id)||0}/{c.max_members} members</span></div><h3>{c.title}</h3><p>{c.description}</p><div className="kinship-card-bottom"><span>/{c.slug}</span>{membershipMap.has(c.id)?<>{membershipMap.get(c.id)==="owner"?<span className="kinship-owner">Circle owner</span>:<form action={leaveCircle}><input type="hidden" name="circle_id" value={c.id}/><button className="kinship-text-button" type="submit">Leave circle</button></form>}</>:<form action={joinCircle}><input type="hidden" name="circle_id" value={c.id}/><button className="button secondary" type="submit" disabled={(memberCounts.get(c.id)||0)>=c.max_members}>Join circle</button></form>}</div>
    {membershipMap.get(c.id)==="owner"?<details className="kinship-challenge-create"><summary>＋ Create team challenge</summary><form action={createCircleChallenge} className="kinship-form"><input type="hidden" name="circle_id" value={c.id}/><label>Challenge title<input name="title" required minLength={3} maxLength={100} placeholder="Complete 20 learning steps"/></label><label>Description<textarea name="description" required minLength={10} maxLength={500} rows={2}/></label><label>Team target completed steps<input name="target_completed_steps" type="number" min="1" max="1000" defaultValue="20"/></label><label>Duration<select name="duration_days" defaultValue="7"><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option></select></label><button className="button primary" type="submit">Launch challenge</button></form></details>:null}</article>)}</div>:<div className="kinship-empty"><h3>Be the first to start a circle.</h3><p>Create a community around a topic you want to learn.</p></div>}
  </section>
  <section className="kinship-section"><div className="kinship-section-heading"><div><p className="eyebrow">SHARED PROGRESS</p><h2>Your team challenges</h2></div><span>Verified learning steps</span></div>
   {visibleChallenges.length?<div className="kinship-challenge-grid">{visibleChallenges.map((ch)=>{const circle=circleRows.find((c)=>c.id===ch.circle_id);const total=totalFor(ch.id);const pct=Math.min(100,Math.round(total/ch.target_completed_steps*100));return <article className="kinship-challenge-card" key={ch.id}><div className="kinship-card-top"><span>{circle?.title||"Learning circle"}</span><span className={"status-pill status-"+(ch.status==="completed"?"published":"in-review")}>{ch.status}</span></div><h3>{ch.title}</h3><p>{ch.description}</p><div className="kinship-progress-track"><span style={{width:pct+"%"}}/></div><div className="kinship-progress-meta"><strong>{total} / {ch.target_completed_steps} steps</strong><span>{pct}%</span></div><small>Your contribution: {mineFor(ch.id)} verified steps · Ends {new Date(ch.ends_at).toLocaleDateString()}</small></article>})}</div>:<div className="kinship-empty"><h3>No team challenges yet.</h3><p>Join a circle or create one, then ask its owner to launch a challenge.</p></div>}
  </section>
  <p className="kinship-footnote">Challenge progress counts completed curriculum steps generated from validated play-session time. It is a participation metric—not a score of mastery or learning quality.</p>
 </main>;
}
