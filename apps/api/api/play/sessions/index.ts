import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, body, currentUser, prepareCors, reply, uuid, validWebOrigin } from "../../_lib/core";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (req.method !== "POST") return reply(res, 405, { error: "Method not allowed." });
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  const input = body<{ gameId?: unknown }>(req);
  if (!input || typeof input.gameId !== "string" || !uuid(input.gameId)) return reply(res, 400, { error: "Invalid game ID." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Sign in to track play progress." });
  const { data, error } = await admin().rpc("start_game_play_session", { p_player_id: user.id, p_game_id: input.gameId });
  if (error || !data?.[0]) { console.error("Play session start failed", error?.message); return reply(res, 409, { error: "This game is not currently available to play." }); }
  return reply(res, 201, { sessionId: data[0].session_id, versionId: data[0].version_id, heartbeatIntervalSeconds: 30 });
}
