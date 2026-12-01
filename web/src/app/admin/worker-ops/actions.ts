"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: roles, error } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  if (error || !roles?.some((item) => item.role === "admin")) redirect("/studio?error=admin-required");
  return supabase;
}

function actionInput(formData: FormData) {
  const versionId = String(formData.get("version_id") || "");
  const reason = String(formData.get("reason") || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(versionId) || reason.length < 8 || reason.length > 500) {
    redirect("/admin/worker-ops?worker_error=invalid");
  }
  return { versionId, reason };
}

export async function retryQuarantinedInspection(formData: FormData) {
  const supabase = await requireAdmin();
  const { versionId, reason } = actionInput(formData);
  const { error } = await supabase.rpc("admin_retry_quarantined_inspection", { p_version_id: versionId, p_reason: reason });
  if (error) {
    console.error("Worker admin retry rejected", error.code || "unknown");
    redirect("/admin/worker-ops?worker_error=retry");
  }
  revalidatePath("/admin/worker-ops");
  redirect("/admin/worker-ops?worker_action=retry");
}

export async function requeueExpiredInspection(formData: FormData) {
  const supabase = await requireAdmin();
  const { versionId, reason } = actionInput(formData);
  const { error } = await supabase.rpc("admin_requeue_expired_inspection", { p_version_id: versionId, p_reason: reason });
  if (error) {
    console.error("Worker admin requeue rejected", error.code || "unknown");
    redirect("/admin/worker-ops?worker_error=requeue");
  }
  revalidatePath("/admin/worker-ops");
  redirect("/admin/worker-ops?worker_action=requeue");
}
