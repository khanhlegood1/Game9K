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

export async function saveLearningPath(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const pathId=String(formData.get("path_id")||"").trim()||null;
 const slug=String(formData.get("slug")||"").trim().toLowerCase();
 const title=String(formData.get("title")||"").trim();
 const description=String(formData.get("description")||"").trim();
 const topic=String(formData.get("topic")||"").trim();
 const level=String(formData.get("level")||"beginner");
 let steps:unknown;
 try { steps=JSON.parse(String(formData.get("steps_json")||"[]")); }
 catch { redirect("/admin/curriculum"+(pathId?"/"+pathId:"/new")+"?error=steps-json"); }
 if(!Array.isArray(steps) || steps.length<1 || steps.length>30) {
  redirect("/admin/curriculum"+(pathId?"/"+pathId:"/new")+"?error=steps-required");
 }
 const {data,error}=await admin.rpc("admin_save_learning_path",{
  p_admin_id:user.id,p_path_id:pathId,p_slug:slug,p_title:title,
  p_description:description,p_topic:topic,p_level:level,p_steps:steps
 });
 if(error || !data) {
  console.error("Curriculum save failed",error?.message);
  const code=error?.message.includes("duplicate key")?"slug-taken":"save";
  redirect("/admin/curriculum"+(pathId?"/"+pathId:"/new")+"?error="+code);
 }
 revalidatePath("/admin/curriculum");
 revalidatePath("/learn");
 revalidatePath("/learn/"+slug);
 redirect("/admin/curriculum/"+data+"?saved=1");
}

export async function publishLearningPath(formData:FormData) {
 const {user,admin}=await requireAdmin();
 const pathId=String(formData.get("path_id")||"");
 if(!/^[0-9a-f-]{36}$/i.test(pathId)) redirect("/admin/curriculum?error=invalid-id");
 const {error}=await admin.rpc("admin_publish_learning_path",{p_admin_id:user.id,p_path_id:pathId});
 if(error) {
  console.error("Curriculum publish failed",error.message);
  redirect("/admin/curriculum/"+pathId+"?error=publish");
 }
 revalidatePath("/admin/curriculum");
 revalidatePath("/learn");
 redirect("/admin/curriculum/"+pathId+"?published=1");
}
