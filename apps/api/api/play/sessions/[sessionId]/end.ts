import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, currentUser, param, prepareCors, reply, uuid, validWebOrigin } from "../../../_lib/core";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (req.method !== "POST") return reply(res, 405, { error: "Method not allowed." });
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  const id = param(req, "sessionId");
  if (!id || !uuid(id)) return reply(res, 400, { error: "Invalid session ID." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const { data, error } = await admin().rpc("end_game_play_session", { p_player_id: user.id, p_session_id: id });
  if (error || !data?.[0]) { console.error("Play session end failed", error?.message); return reply(res, 409, { error: "Play session could not be closed." }); }
  return reply(res, 200, { activeSeconds: data[0].active_seconds, xpAwarded: data[0].xp_awarded, questRewards: data[0].quest_rewards });
}
