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
  const { data, error } = await admin().rpc("heartbeat_game_play_session", { p_player_id: user.id, p_session_id: id });
  if (error) { const tooSoon = error.message.includes("heartbeat_too_soon"); return reply(res, tooSoon ? 429 : 409, { error: tooSoon ? "Heartbeat received too soon." : "Play session is no longer active." }); }
  return reply(res, 200, { recordedAt: data });
}
