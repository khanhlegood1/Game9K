import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { submitFeedback } from "@/app/create/actions";
import "../showcase.css";
export const dynamic="force-dynamic";
type Project={id:string;slug:string;title:string;summary:string;project_url:string;repository_url:string|null;feedback_enabled:boolean;owner_id:string;profiles:{display_name:string}|null;knowledge_nodes:{title:string;description:string;measurable_criteria:string|null}|null;learning_circles:{title:string}|null};
type Feedback={id:string;feedback_type:string;content:string;created_at:string};
export default async function ShowcaseProjectPage({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<Record<string,string|undefined>>}){
 const {slug}=await params;const query=await searchParams;const admin=createAdminClient();
 const {data}=await admin.from("creator_projects").select("id,slug,title,summary,project_url,repository_url,feedback_enabled,owner_id,profiles:profiles!creator_projects_owner_id_fkey(display_name),knowledge_nodes:knowledge_nodes!creator_projects_objective_id_fkey(title,description,measurable_criteria),learning_circles:learning_circles!creator_projects_circle_id_fkey(title)").eq("slug",slug).eq("status","published").maybeSingle();
 if(!data)notFound();const project=data as unknown as Project;
 const {data:feedback}=await admin.from("creator_project_feedback").select("id,feedback_type,content,created_at").eq("project_id",project.id).order("created_at",{ascending:false}).limit(100);
 const feedbackRows=(feedback||[]) as Feedback[];const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();
 const {data:existing}=user?await admin.from("creator_project_feedback").select("id").eq("project_id",project.id).eq("author_id",user.id).maybeSingle():{data:null};
 return <main className="site-shell showcase-shell"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/kinship">KINSHIP</Link><Link href="/showcase">SHOWCASE</Link></nav><Link className="sign-in" href="/create">CREATE</Link></header>
 <article className="showcase-detail"><Link className="showcase-back" href="/showcase">← All projects</Link><p className="eyebrow">K3 KREATE · PROJECT</p><h1>{project.title}<span className="mint">.</span></h1><p className="showcase-author">By {project.profiles?.display_name||"GAME9K creator"}{project.learning_circles?" · "+project.learning_circles.title:""}</p><p className="showcase-summary">{project.summary}</p><div className="showcase-detail-links"><a className="button primary" href={project.project_url} target="_blank" rel="noopener noreferrer">Open live demo ↗</a>{project.repository_url&&<a className="button secondary" href={project.repository_url} target="_blank" rel="noopener noreferrer">View repository ↗</a>}</div>
 <section className="showcase-objective showcase-objective-large"><small>CONNECTED K1 KNOWLEDGE OBJECTIVE</small><h2>{project.knowledge_nodes?.title||"Learning objective"}</h2><p>{project.knowledge_nodes?.description}</p>{project.knowledge_nodes?.measurable_criteria&&<strong>Evidence criteria: {project.knowledge_nodes.measurable_criteria}</strong>}</section>
 <section className="showcase-feedback"><div className="showcase-section-title"><div><p className="eyebrow">COMMUNITY REVIEW</p><h2>Useful feedback</h2></div><span>{feedbackRows.length} responses</span></div>
 {query.error&&<p className="create-notice error">Feedback could not be submitted. You may have already responded.</p>}{query.feedback&&<p className="create-notice">Feedback submitted.</p>}
 {project.feedback_enabled&&user&&user.id!==project.owner_id&&!existing&&<form action={submitFeedback} className="showcase-feedback-form"><input type="hidden" name="project_slug" value={project.slug}/><label>Feedback type<select name="feedback_type" defaultValue="helpful"><option value="helpful">Helpful</option><option value="question">Question</option><option value="suggestion">Suggestion</option></select></label><label>Your feedback<textarea name="content" required minLength={10} maxLength={1000} rows={3} placeholder="Be specific and constructive."/></label><button className="button primary" type="submit">Submit feedback</button></form>}
 {existing&&<p className="showcase-feedback-note">You have already submitted feedback for this project.</p>}
 {feedbackRows.length?<div className="showcase-feedback-list">{feedbackRows.map((f)=><article key={f.id}><span>{f.feedback_type}</span><p>{f.content}</p><time>{new Date(f.created_at).toLocaleDateString()}</time></article>)}</div>:<p className="showcase-feedback-note">No feedback yet. Be the first to offer a useful suggestion.</p>}
 </section></article></main>;
}