"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
async function requirePlayer() {
 const supabase=await createClient(); const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:roles,error}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(error||!roles?.some((r)=>r.role==="player")) redirect("/studio?error=player-required");
 return {user,admin:createAdminClient()};
}
export async function saveProject(formData:FormData) {
 const {user,admin}=await requirePlayer();
 const optional=(v:FormDataEntryValue|null)=>{const s=String(v||"").trim();return s||null;};
 const {data,error}=await admin.rpc("k3_save_creator_project",{p_player_id:user.id,p_project_id:null,p_slug:String(formData.get("slug")||"").trim().toLowerCase(),p_title:String(formData.get("title")||"").trim(),p_summary:String(formData.get("summary")||"").trim(),p_project_url:String(formData.get("project_url")||"").trim(),p_repository_url:optional(formData.get("repository_url")),p_objective_id:String(formData.get("objective_id")||""),p_circle_id:optional(formData.get("circle_id")),p_feedback_enabled:formData.get("feedback_enabled")==="on"});
 if(error||!data){console.error("Save project failed",error?.message);redirect("/create?error=save");}
 revalidatePath("/create");revalidatePath("/showcase");redirect("/create?saved=1");
}
export async function publishProject(formData:FormData) {
 const {user,admin}=await requirePlayer();const {error}=await admin.rpc("k3_publish_creator_project",{p_player_id:user.id,p_project_id:String(formData.get("project_id")||"")});
 if(error){console.error("Publish project failed",error.message);redirect("/create?error=publish");}
 revalidatePath("/create");revalidatePath("/showcase");redirect("/create?published=1");
}
export async function archiveProject(formData:FormData) {
 const {user,admin}=await requirePlayer();const {error}=await admin.rpc("k3_archive_creator_project",{p_player_id:user.id,p_project_id:String(formData.get("project_id")||"")});
 if(error){console.error("Archive project failed",error.message);redirect("/create?error=archive");}
 revalidatePath("/create");revalidatePath("/showcase");redirect("/create?archived=1");
}
export async function submitFeedback(formData:FormData) {
 const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();const slug=String(formData.get("project_slug")||"");
 if(!user) redirect("/login");const admin=createAdminClient();
 const {data:project}=await admin.from("creator_projects").select("id").eq("slug",slug).eq("status","published").maybeSingle();
 if(!project) redirect("/showcase/"+encodeURIComponent(slug)+"?error=unavailable");
 const {error}=await admin.rpc("k3_submit_project_feedback",{p_player_id:user.id,p_project_id:project.id,p_feedback_type:String(formData.get("feedback_type")||""),p_content:String(formData.get("content")||"").trim()});
 if(error){console.error("Feedback failed",error.message);redirect("/showcase/"+encodeURIComponent(slug)+"?error=feedback");}
 revalidatePath("/showcase/"+slug);redirect("/showcase/"+slug+"?feedback=sent");
}