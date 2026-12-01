"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function requireAdmin() {
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:roles,error}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(error || !roles?.some((item)=>item.role==="admin")) redirect("/studio?error=admin-required");
 return {user,admin:createAdminClient()};
}
export async function saveKnowledgeNode(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const rawParent=String(formData.get("parent_id")||"").trim();
 const nodeType=String(formData.get("node_type")||"");
 const {data,error}=await admin.rpc("admin_save_knowledge_node",{
  p_admin_id:user.id,p_node_id:null,p_parent_id:rawParent||null,p_node_type:nodeType,
  p_slug:String(formData.get("slug")||"").trim().toLowerCase(),
  p_title:String(formData.get("title")||"").trim(),
  p_description:String(formData.get("description")||"").trim(),
  p_level:String(formData.get("level")||"all-levels"),
  p_measurable_criteria:nodeType==="objective"?String(formData.get("measurable_criteria")||"").trim():null,
  p_sort_order:Number(formData.get("sort_order")||0)
 });
 if(error || !data) { console.error("Knowledge node save failed",error?.message); redirect("/admin/knowledge?error=save"); }
 revalidatePath("/admin/knowledge"); revalidatePath("/learn");
 redirect("/admin/knowledge?saved=1");
}
export async function publishKnowledgeNode(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const id=String(formData.get("node_id")||"");
 if(!/^[0-9a-f-]{36}$/i.test(id)) redirect("/admin/knowledge?error=invalid-id");
 const {error}=await admin.rpc("admin_publish_knowledge_node",{p_admin_id:user.id,p_node_id:id});
 if(error) { console.error("Knowledge publish failed",error.message); redirect("/admin/knowledge?error=publish"); }
 revalidatePath("/admin/knowledge"); revalidatePath("/learn");
 redirect("/admin/knowledge?published=1");
}
export async function mapGameKnowledge(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const {error}=await admin.rpc("admin_map_game_knowledge",{
  p_admin_id:user.id,p_game_id:String(formData.get("game_id")||""),
  p_node_id:String(formData.get("node_id")||""),
  p_mapping_strength:Number(formData.get("mapping_strength")||3),
  p_evidence_note:String(formData.get("evidence_note")||"").trim()
 });
 if(error) { console.error("Game knowledge mapping failed",error.message); redirect("/admin/knowledge?error=game-map"); }
 revalidatePath("/admin/knowledge"); redirect("/admin/knowledge?mapped=game");
}
export async function mapStepKnowledge(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const {error}=await admin.rpc("admin_map_learning_step_knowledge",{
  p_admin_id:user.id,p_step_id:String(formData.get("step_id")||""),
  p_node_id:String(formData.get("node_id")||""),
  p_relation:String(formData.get("relation")||"primary")
 });
 if(error) { console.error("Step knowledge mapping failed",error.message); redirect("/admin/knowledge?error=step-map"); }
 revalidatePath("/admin/knowledge"); redirect("/admin/knowledge?mapped=step");
}
