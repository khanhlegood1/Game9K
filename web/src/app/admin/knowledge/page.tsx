import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveKnowledgeNode,publishKnowledgeNode,mapGameKnowledge,mapStepKnowledge } from "./actions";
export const dynamic="force-dynamic";
type SearchParams=Promise<Record<string,string|undefined>>;
const labels:Record<string,string>={domain:"DOMAIN",concept:"CONCEPT",skill:"SKILL",objective:"OBJECTIVE"};
export default async function AdminKnowledgePage({searchParams}:{searchParams:SearchParams}) {
 const params=await searchParams;
 const supabase=await createClient(); const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(!roles?.some((item)=>item.role==="admin")) redirect("/studio?error=admin-required");
 const admin=createAdminClient();
 const [{data:nodes},{data:games},{data:steps},{data:gameMaps},{data:stepMaps}]=await Promise.all([
  admin.from("knowledge_nodes").select("id,parent_id,node_type,slug,title,description,level,measurable_criteria,status,sort_order").order("sort_order").order("title"),
  admin.from("games").select("id,title,slug").eq("status","published").not("published_version_id","is",null).order("title"),
  admin.from("learning_path_steps").select("id,title,path_id,learning_paths!inner(title,status)").eq("learning_paths.status","draft").order("step_order").limit(200),
  admin.from("game_knowledge_mappings").select("game_id,node_id"),
  admin.from("learning_step_knowledge_mappings").select("step_id,node_id")
 ]);
 const all=nodes||[];
 const byId=new Map(all.map((n)=>[n.id,n]));
 const children=new Map<string,typeof all>();
 for(const n of all){if(n.parent_id)children.set(n.parent_id,[...(children.get(n.parent_id)||[]),n]);}
 const objectiveNodes=all.filter((n)=>n.node_type==="objective"&&n.status==="published");
 const publishedParents=all.filter((n)=>n.status==="published");
 const gameOptions=games||[];
 const stepOptions=steps||[];
 const typeParent=(type:string)=>type==="concept"?"domain":type==="skill"?"concept":type==="objective"?"skill":null;
 const count=(items:{game_id?:string;step_id?:string;node_id:string}[],field:"game_id"|"step_id")=>items.length;
 return <main className="site-shell admin-curriculum-shell admin-knowledge-shell">
  <header className="topbar"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><nav><Link href="/studio">STUDIO</Link><Link href="/admin/curriculum">CURRICULUM</Link><Link href="/learn">LEARN</Link></nav><span className="admin-top-label">ADMIN · K1 KNOW</span></header>
  <section className="studio-heading"><p className="eyebrow">K1 KNOW · KNOWLEDGE OPERATIONS</p><h1>Knowledge <span className="mint">Studio.</span></h1><p className="muted-copy">Build a governed learning taxonomy from subject domains to measurable objectives, then connect objectives to published games and curriculum steps.</p><div className="studio-actions"><Link className="button secondary" href="/admin/curriculum">Curriculum Studio</Link><Link className="button secondary" href="/learn">Public LEARN</Link></div></section>
  {params.error&&<p className="knowledge-notice error">Action failed ({params.error}). Check required fields, parent status, and published game/path requirements.</p>}
  {(params.saved||params.published||params.mapped)&&<p className="knowledge-notice">Knowledge framework updated successfully.</p>}
  <section className="knowledge-stats"><div><span>TAXONOMY NODES</span><strong>{all.length}</strong></div><div><span>PUBLISHED OBJECTIVES</span><strong>{objectiveNodes.length}</strong></div><div><span>GAME MAPPINGS</span><strong>{gameMaps?.length||0}</strong></div><div><span>STEP MAPPINGS</span><strong>{stepMaps?.length||0}</strong></div></section>
  <section className="knowledge-panel"><div className="knowledge-panel-head"><div><p className="eyebrow">AUTHORING</p><h2>Create taxonomy node</h2></div><span>Domain → Concept → Skill → Objective</span></div>
   <form action={saveKnowledgeNode} className="knowledge-form">
    <div className="knowledge-form-grid">
     <label>Node type<select name="node_type" defaultValue="domain"><option value="domain">Domain</option><option value="concept">Concept</option><option value="skill">Skill</option><option value="objective">Objective</option></select></label>
     <label>Parent node<select name="parent_id" defaultValue=""><option value="">No parent (Domain only)</option>{publishedParents.map((n)=><option key={n.id} value={n.id}>{labels[n.node_type]} · {n.title}</option>)}</select></label>
     <label>Slug<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="e.g. mathematical-reasoning"/></label>
     <label>Title<input name="title" required minLength={3} maxLength={120}/></label>
     <label>Level<select name="level" defaultValue="all-levels"><option value="all-levels">All levels</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
     <label>Sort order<input name="sort_order" type="number" min="0" max="10000" defaultValue="0"/></label>
     <label className="knowledge-wide">Description<textarea name="description" required minLength={10} maxLength={1200} rows={3}/></label>
     <label className="knowledge-wide">Measurable success criteria (Objectives only)<textarea name="measurable_criteria" minLength={5} maxLength={500} rows={2} placeholder="Learner can correctly compare two fractions with unlike denominators."/></label>
    </div><button className="button primary" type="submit">Save draft node</button><p className="knowledge-help">Choose a parent of the immediately preceding type. Objective nodes require measurable criteria. Publishing is a separate action.</p>
   </form>
  </section>
  <section className="knowledge-tree"><div className="knowledge-panel-head"><div><p className="eyebrow">TAXONOMY</p><h2>Knowledge hierarchy</h2></div><span>{all.length} nodes</span></div>
   {all.filter((n)=>n.node_type==="domain").map((domain)=><div className="knowledge-domain" key={domain.id}><div className="knowledge-node-row"><div><span className="knowledge-type">{labels[domain.node_type]}</span><strong>{domain.title}</strong><small>/{domain.slug}</small></div><div><span className={"status-pill status-"+domain.status}>{domain.status}</span>{domain.status==="draft"&&<form action={publishKnowledgeNode}><input type="hidden" name="node_id" value={domain.id}/><button className="knowledge-publish" type="submit">Publish</button></form>}</div></div>
    {(children.get(domain.id)||[]).map((concept)=><div className="knowledge-branch" key={concept.id}><div className="knowledge-node-row"><div><span className="knowledge-type">{labels[concept.node_type]}</span><strong>{concept.title}</strong><small>/{concept.slug}</small></div><div><span className={"status-pill status-"+concept.status}>{concept.status}</span>{concept.status==="draft"&&<form action={publishKnowledgeNode}><input type="hidden" name="node_id" value={concept.id}/><button className="knowledge-publish" type="submit">Publish</button></form>}</div></div>
     {(children.get(concept.id)||[]).map((skill)=><div className="knowledge-branch" key={skill.id}><div className="knowledge-node-row"><div><span className="knowledge-type">{labels[skill.node_type]}</span><strong>{skill.title}</strong><small>/{skill.slug}</small></div><div><span className={"status-pill status-"+skill.status}>{skill.status}</span>{skill.status==="draft"&&<form action={publishKnowledgeNode}><input type="hidden" name="node_id" value={skill.id}/><button className="knowledge-publish" type="submit">Publish</button></form>}</div></div>
      {(children.get(skill.id)||[]).map((objective)=><div className="knowledge-branch knowledge-objective" key={objective.id}><div className="knowledge-node-row"><div><span className="knowledge-type">{labels[objective.node_type]}</span><strong>{objective.title}</strong><small>{objective.measurable_criteria}</small></div><div><span className={"status-pill status-"+objective.status}>{objective.status}</span>{objective.status==="draft"&&<form action={publishKnowledgeNode}><input type="hidden" name="node_id" value={objective.id}/><button className="knowledge-publish" type="submit">Publish</button></form>}</div></div></div>)}
     </div>)}
    </div>)}
   </div>)}
   {!all.length&&<div className="admin-no-steps">No knowledge nodes yet. Create the first Domain above.</div>}
  </section>
  <section className="knowledge-mapping-grid">
   <div className="knowledge-panel"><div className="knowledge-panel-head"><div><p className="eyebrow">GAME → OBJECTIVE</p><h2>Map published game</h2></div></div>
    {objectiveNodes.length&&gameOptions.length?<form action={mapGameKnowledge} className="knowledge-form"><label>Published game<select name="game_id" required>{gameOptions.map((g)=><option key={g.id} value={g.id}>{g.title||g.slug}</option>)}</select></label><label>Published objective<select name="node_id" required>{objectiveNodes.map((n)=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label><div className="knowledge-form-grid"><label>Mapping strength (1–5)<select name="mapping_strength" defaultValue="3">{[1,2,3,4,5].map((n)=><option key={n} value={n}>{n}</option>)}</select></label><label>Evidence note<input name="evidence_note" required minLength={5} maxLength={500} placeholder="Which game mechanic supports this objective?"/></label></div><button className="button primary" type="submit">Save game mapping</button></form>:<p className="knowledge-help">Publish at least one game and one Objective to create mappings.</p>}
   </div>
   <div className="knowledge-panel"><div className="knowledge-panel-head"><div><p className="eyebrow">CURRICULUM STEP → OBJECTIVE</p><h2>Map draft step</h2></div></div>
    {objectiveNodes.length&&stepOptions.length?<form action={mapStepKnowledge} className="knowledge-form"><label>Draft learning step<select name="step_id" required>{stepOptions.map((s:any)=><option key={s.id} value={s.id}>{s.learning_paths?.title||"Draft path"} · {s.title}</option>)}</select></label><label>Published objective<select name="node_id" required>{objectiveNodes.map((n)=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label><label>Relation<select name="relation" defaultValue="primary"><option value="primary">Primary objective</option><option value="supporting">Supporting objective</option></select></label><button className="button primary" type="submit">Save step mapping</button></form>:<p className="knowledge-help">Create a draft learning path and publish at least one Objective before mapping.</p>}
   </div>
  </section>
  <p className="knowledge-help knowledge-footnote">Publishing a taxonomy node requires its parent to be published first. Published nodes are immutable; create a new slug for revisions. Mapping strength is editorial metadata, not proof of learning effectiveness.</p>
 </main>;
}
