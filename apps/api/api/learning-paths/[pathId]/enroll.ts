import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, currentUser, param, prepareCors, reply, uuid, validWebOrigin } from "../../_lib/core";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (req.method !== "POST") return reply(res, 405, { error: "Method not allowed." });
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  const id = param(req, "pathId");
  if (!id || !uuid(id)) return reply(res, 400, { error: "Invalid learning path ID." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const { data, error } = await admin().rpc("enroll_learning_path", { p_player_id: user.id, p_path_id: id });
  if (error || !data) { console.error("Learning path enrollment failed", error?.message); return reply(res, 409, { error: "This learning path is not available for enrollment." }); }
  return reply(res, 200, { enrollmentId: data });
}
