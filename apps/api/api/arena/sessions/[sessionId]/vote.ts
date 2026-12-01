import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, body, currentUser, param, prepareCors, reply, validWebOrigin, uuid } from "../../../_lib/core";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  if (req.method !== "POST") { res.setHeader("Allow", "POST, OPTIONS"); return reply(res, 405, { error: "Method not allowed." }); }
  const sessionId = param(req, "sessionId");
  const input = body<{ choice?: unknown; feedback?: unknown }>(req);
  if (!sessionId || !uuid(sessionId) || !input || !["left", "right", "tie", "neither"].includes(String(input.choice)) ||
      (input.feedback !== undefined && typeof input.feedback !== "string") || (typeof input.feedback === "string" && input.feedback.length > 2000)) {
    return reply(res, 400, { error: "Invalid vote or feedback." });
  }
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const { data, error } = await admin().rpc("record_playtest_vote", {
    p_session_id: sessionId, p_player_id: user.id, p_choice: input.choice, p_feedback: input.feedback || ""
  });
  if (error) {
    console.error("Arena vote failed", error.message);
    return reply(res, 409, { error: "Both builds must be played before one final vote can be submitted." });
  }
  return reply(res, 201, { voteId: data, accepted: true });
}
