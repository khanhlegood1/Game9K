"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

async function requirePlayer() {
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const {data:roles,error}=await supabase.from("user_roles").select("role").eq("user_id",user.id);
 if(error || !roles?.some((item)=>item.role==="player")) redirect("/studio?error=player-required");
 return {user,admin:createAdminClient()};
}
export async function submitLaunchpadContribution(formData:FormData) {
 const {user,admin}=await requirePlayer();
 const milestoneId=String(formData.get("milestone_id")||"");
 const evidenceUrl=String(formData.get("evidence_url")||"").trim();
 const note=String(formData.get("note")||"").trim();
 const {error}=await admin.rpc("k4_submit_launchpad_contribution",{
  p_player_id:user.id,p_milestone_id:milestoneId,p_evidence_url:evidenceUrl,p_note:note
 });
 if(error) {
  console.error("Launchpad contribution failed",error.message);
  const code=error.message.includes("23505")?"already-submitted":"submit";
  redirect("/launchpad?error="+code);
 }
 revalidatePath("/launchpad");
 redirect("/launchpad?submitted=1");
}
