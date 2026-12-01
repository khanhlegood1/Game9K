import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, body, currentUser, param, prepareCors, reply, validWebOrigin, uuid } from "../../../_lib/core";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  if (req.method !== "POST") { res.setHeader("Allow", "POST, OPTIONS"); return reply(res, 405, { error: "Method not allowed." }); }
  const sessionId = param(req, "sessionId");
  const input = body<{ side?: unknown; action?: unknown }>(req);
  if (!sessionId || !uuid(sessionId) || !input || !["left", "right"].includes(String(input.side)) || !["start", "complete"].includes(String(input.action))) {
    return reply(res, 400, { error: "Invalid play phase." });
  }
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const { data, error } = await admin().rpc("record_playtest_phase", {
    p_session_id: sessionId, p_player_id: user.id, p_side: input.side, p_action: input.action
  });
  if (error) {
    console.error("Arena phase event failed", error.message);
    return reply(res, 409, { error: "Play phase could not be recorded. Follow the left-then-right test flow." });
  }
  return reply(res, 200, { recordedAt: data });
}
