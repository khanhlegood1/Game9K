import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, currentUser, param, prepareCors, reply, validWebOrigin, uuid } from "../../_lib/core";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return reply(res, 405, { error: "Method not allowed." });
  }

  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });

  const db = admin();
  const { data: roles, error: roleError } = await db
    .from("user_roles").select("role").eq("user_id", user.id);
  if (roleError) return reply(res, 500, { error: "Could not verify administrator access." });
  if (!roles?.some((item: { role: string }) => item.role === "admin")) {
    return reply(res, 403, { error: "Administrator access required." });
  }

  const rawLimit = param(req, "limit");
  const parsedLimit = rawLimit ? Number(rawLimit) : 50;
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
    return reply(res, 400, { error: "Limit must be an integer from 1 to 100." });
  }
  const versionId = param(req, "versionId");
  if (versionId && !uuid(versionId)) return reply(res, 400, { error: "Invalid version ID." });

  let query = db.from("worker_admin_audit_events")
    .select("id,actor_user_id,action,game_version_id,reason,metadata,created_at")
    .order("created_at", { ascending: false })
    .limit(parsedLimit);
  if (versionId) query = query.eq("game_version_id", versionId);

  const { data, error } = await query;
  if (error) {
    console.error("Worker admin audit query failed", error.message);
    return reply(res, 500, { error: "Could not load worker administration audit events." });
  }
  return reply(res, 200, { events: data || [] });
}
