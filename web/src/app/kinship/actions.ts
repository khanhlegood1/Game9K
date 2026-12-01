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
export async function createCircle(formData:FormData) {
 const {user,admin}=await requirePlayer();
 const {error}=await admin.rpc("create_learning_circle",{
  p_player_id:user.id,p_slug:String(formData.get("slug")||"").trim().toLowerCase(),
  p_title:String(formData.get("title")||"").trim(),p_description:String(formData.get("description")||"").trim(),
  p_topic:String(formData.get("topic")||"").trim(),p_max_members:Number(formData.get("max_members")||20)
 });
 if(error){console.error("Create learning circle failed",error.message);redirect("/kinship?error=create");}
 revalidatePath("/kinship");redirect("/kinship?created=1");
}
export async function joinCircle(formData:FormData) {
 const {user,admin}=await requirePlayer();
 const {error}=await admin.rpc("join_learning_circle",{p_player_id:user.id,p_circle_id:String(formData.get("circle_id")||"")});
 if(error){console.error("Join learning circle failed",error.message);redirect("/kinship?error=join");}
 revalidatePath("/kinship");redirect("/kinship?joined=1");
}
export async function leaveCircle(formData:FormData) {
 const {user,admin}=await requirePlayer();
 const {error}=await admin.rpc("leave_learning_circle",{p_player_id:user.id,p_circle_id:String(formData.get("circle_id")||"")});
 if(error){console.error("Leave learning circle failed",error.message);redirect("/kinship?error=leave");}
 revalidatePath("/kinship");redirect("/kinship?left=1");
}
export async function createCircleChallenge(formData:FormData) {
 const {user,admin}=await requirePlayer();
 const days=Math.min(30,Math.max(1,Number(formData.get("duration_days")||7)));
 const startsAt=new Date();
 const endsAt=new Date(startsAt.getTime()+days*86400000);
 const {error}=await admin.rpc("create_learning_circle_challenge",{
  p_player_id:user.id,p_circle_id:String(formData.get("circle_id")||""),
  p_title:String(formData.get("title")||"").trim(),p_description:String(formData.get("description")||"").trim(),
  p_target_completed_steps:Number(formData.get("target_completed_steps")||10),
  p_starts_at:startsAt.toISOString(),p_ends_at:endsAt.toISOString()
 });
 if(error){console.error("Create circle challenge failed",error.message);redirect("/kinship?error=challenge");}
 revalidatePath("/kinship");redirect("/kinship?challenge=created");
}
