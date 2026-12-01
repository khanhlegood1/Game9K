import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, currentUser, param, prepareCors, reply, validWebOrigin, uuid } from "../../../_lib/core";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  if (req.method !== "POST") { res.setHeader("Allow", "POST, OPTIONS"); return reply(res, 405, { error: "Method not allowed." }); }
  const battleId = param(req, "battleId");
  if (!battleId || !uuid(battleId)) return reply(res, 400, { error: "Invalid battle ID." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const db = admin();
  const { data: roles, error: roleError } = await db.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some((item: any) => item.role === "developer" || item.role === "admin")) return reply(res, 403, { error: "Developer access required." });
  const { error } = await db.rpc("close_playtest_battle", { p_battle_id: battleId, p_actor_id: user.id });
  if (error) {
    console.error("Arena battle closure failed", error.message);
    return reply(res, 409, { error: "Battle could not be closed. Only the game owner or an admin can close it." });
  }
  return reply(res, 200, { closed: true });
}
