import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, body, currentUser, param, prepareCors, reply, validWebOrigin, uuid } from "./core";

type InspectionAction = "retry" | "requeue";

export async function handleInspectionAction(
  req: VercelRequest,
  res: VercelResponse,
  action: InspectionAction
) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return reply(res, 405, { error: "Method not allowed." });
  }

  const versionId = param(req, "versionId");
  if (!versionId || !uuid(versionId)) return reply(res, 400, { error: "Invalid version ID." });

  const input = body<{ reason?: unknown }>(req);
  if (typeof input?.reason !== "string") return reply(res, 400, { error: "A reason is required." });
  const reason = input.reason.trim();
  if (reason.length < 8 || reason.length > 500) {
    return reply(res, 400, { error: "Reason must contain 8–500 characters." });
  }

  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });

  // Preflight authorization improves API responses; the database RPC repeats
  // the admin check using auth.uid() and remains the authoritative boundary.
  const serviceDb = admin();
  const { data: roles, error: roleError } = await serviceDb
    .from("user_roles").select("role").eq("user_id", user.id);
  if (roleError) return reply(res, 500, { error: "Could not verify administrator access." });
  if (!roles?.some((item: { role: string }) => item.role === "admin")) {
    return reply(res, 403, { error: "Administrator access required." });
  }

  const rpc = action === "retry"
    ? "admin_retry_quarantined_inspection"
    : "admin_requeue_expired_inspection";
  const { data, error } = await serviceDb.rpc(rpc, {
    p_actor_user_id: user.id,
    p_version_id: versionId,
    p_reason: reason
  });

  if (error) {
    if (error.code === "42501") return reply(res, 403, { error: "Administrator access required." });
    if (error.code === "22023") return reply(res, 409, {
      error: action === "retry"
        ? "This version is not eligible for a manual retry."
        : "This inspection lease is not expired or is no longer eligible for requeue."
    });
    console.error("Worker inspection admin action failed", { action, code: error.code, message: error.message });
    return reply(res, 500, { error: "Worker inspection action failed." });
  }

  return reply(res, 200, { success: true, action, versionId, auditEventId: data });
}
