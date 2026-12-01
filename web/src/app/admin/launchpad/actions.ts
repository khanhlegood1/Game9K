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
function dateValue(value:FormDataEntryValue|null) {
 const parsed=new Date(String(value||""));
 if(Number.isNaN(parsed.getTime())) redirect("/admin/launchpad?error=date");
 return parsed.toISOString();
}
export async function createLaunchpadProgram(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const {error}=await admin.rpc("admin_save_launchpad_program",{
  p_admin_id:user.id,p_program_id:null,p_slug:String(formData.get("slug")||"").trim().toLowerCase(),
  p_title:String(formData.get("title")||"").trim(),p_summary:String(formData.get("summary")||"").trim(),
  p_starts_at:dateValue(formData.get("starts_at")),p_ends_at:dateValue(formData.get("ends_at"))
 });
 if(error){console.error("Launchpad program save failed",error.message);redirect("/admin/launchpad?error=program");}
 revalidatePath("/admin/launchpad");redirect("/admin/launchpad?saved=program");
}
export async function createLaunchpadMilestone(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const {error}=await admin.rpc("admin_save_launchpad_milestone",{
  p_admin_id:user.id,p_milestone_id:null,p_program_id:String(formData.get("program_id")||""),
  p_slug:String(formData.get("slug")||"").trim().toLowerCase(),p_title:String(formData.get("title")||"").trim(),
  p_description:String(formData.get("description")||"").trim(),p_deliverables:String(formData.get("deliverables")||"").trim(),
  p_game_version_id:String(formData.get("game_version_id")||""),
  p_starts_at:dateValue(formData.get("starts_at")),p_ends_at:dateValue(formData.get("ends_at"))
 });
 if(error){console.error("Launchpad milestone save failed",error.message);redirect("/admin/launchpad?error=milestone");}
 revalidatePath("/admin/launchpad");revalidatePath("/launchpad");redirect("/admin/launchpad?saved=milestone");
}
export async function publishLaunchpadProgram(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const programId=String(formData.get("program_id")||"");
 const {error}=await admin.rpc("admin_publish_launchpad_program",{p_admin_id:user.id,p_program_id:programId});
 if(error){console.error("Launchpad publish failed",error.message);redirect("/admin/launchpad?error=publish");}
 revalidatePath("/admin/launchpad");revalidatePath("/launchpad");redirect("/admin/launchpad?published=1");
}
export async function reviewLaunchpadContribution(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const {error}=await admin.rpc("admin_review_launchpad_contribution",{
  p_admin_id:user.id,p_contribution_id:String(formData.get("contribution_id")||""),
  p_decision:String(formData.get("decision")||""),p_review_note:String(formData.get("review_note")||"").trim()
 });
 if(error){console.error("Launchpad review failed",error.message);redirect("/admin/launchpad?error=review");}
 revalidatePath("/admin/launchpad");revalidatePath("/launchpad");redirect("/admin/launchpad?reviewed=1");
}
