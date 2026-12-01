import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import "./showcase.css";
export const dynamic="force-dynamic";
type Project={id:string;slug:string;title:string;summary:string;project_url:string;published_at:string;profiles:{display_name:string}|null;knowledge_nodes:{title:string}|null};
export default async function ShowcasePage(){
 const admin=createAdminClient();
 const {data}=await admin.from("creator_projects").select("id,slug,title,summary,project_url,published_at,profiles:profiles!creator_projects_owner_id_fkey(display_name),knowledge_nodes:knowledge_nodes!creator_projects_objective_id_fkey(title)").eq("status","published").order("published_at",{ascending:false}).limit(100);
 const projects=(data||[]) as unknown as Project[];
 return <main className="site-shell showcase-shell"><header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/games">PLAY</Link><Link href="/learn">LEARN</Link><Link href="/kinship">KINSHIP</Link><Link href="/showcase">SHOWCASE</Link></nav><Link className="sign-in" href="/create">CREATE</Link></header>
 <section className="studio-heading showcase-heading"><p className="eyebrow">K3 KREATE · COMMUNITY PORTFOLIO</p><h1>Ideas made <span className="mint">real.</span></h1><p className="muted-copy">Explore projects built through learning and connected to measurable knowledge objectives.</p><Link className="button primary" href="/create">Share your project →</Link></section>
 {projects.length?<section className="showcase-grid">{projects.map((p)=><article className="showcase-card" key={p.id}><div className="showcase-card-top"><span>K1 OBJECTIVE</span><span>{p.profiles?.display_name||"GAME9K creator"}</span></div><h2>{p.title}</h2><p>{p.summary}</p><div className="showcase-objective"><small>LEARNING OBJECTIVE</small><strong>{p.knowledge_nodes?.title||"Published objective"}</strong></div><div className="showcase-card-links"><Link href={"/showcase/"+p.slug}>Project details →</Link><a href={p.project_url} target="_blank" rel="noopener noreferrer">Live demo ↗</a></div></article>)}</section>:<div className="showcase-empty"><h2>The showcase is just getting started.</h2><p>Publish a project linked to a K1 objective to appear here.</p><Link href="/create">Create a project →</Link></div>}
 </main>;
}