import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import CurriculumEditor from "../CurriculumEditor";

export const dynamic="force-dynamic";

export default async function NewCurriculumPage() {
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(!roles?.some((item)=>item.role==="admin"))redirect("/studio?error=admin-required");
 const {data:games}=await createAdminClient().from("games").select("id,title,slug,category")
  .eq("status","published").not("published_version_id","is",null).order("title").limit(500);
 return <main className="site-shell admin-curriculum-shell">
  <header className="topbar"><Link className="brand" href="/admin/curriculum"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><Link className="button secondary" href="/admin/curriculum">← All paths</Link></header>
  <section className="studio-heading"><p className="eyebrow">NEW CURRICULUM · DRAFT</p><h1>Create a <span className="mint">learning path.</span></h1><p className="muted-copy">Define the topic, learning level and ordered game steps. You can preview the draft before publishing.</p></section>
  <CurriculumEditor path={{slug:"",title:"",description:"",topic:"",level:"beginner"}} games={games||[]} steps={[]}/>
  {!games?.length?<p className="notice">No published games are available. Publish at least one game before authoring a learning path.</p>:null}
 </main>;
}
