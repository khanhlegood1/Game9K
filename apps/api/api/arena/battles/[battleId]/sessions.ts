import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, currentUser, param, prepareCors, reply, validWebOrigin, uuid } from "../../../_lib/core";
import { assertArenaPreviewConfiguration, createArenaPreviewUrl } from "../../../_lib/arena-preview";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  if (req.method !== "POST") { res.setHeader("Allow", "POST, OPTIONS"); return reply(res, 405, { error: "Method not allowed." }); }
  const battleId = param(req, "battleId");
  if (!battleId || !uuid(battleId)) return reply(res, 400, { error: "Invalid battle ID." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Sign in to enter the Arena." });
  try { assertArenaPreviewConfiguration(); } catch { return reply(res, 503, { error: "Arena preview runtime is not configured." }); }
  const db = admin();
  const { data, error } = await db.rpc("start_playtest_session", { p_battle_id: battleId, p_player_id: user.id });
  if (error || !data?.[0]) {
    return reply(res, 409, { error: error?.message === "already_participated" ? "You have already used your vote in this battle." : "This battle is unavailable or you have already participated." });
  }
  const result = data[0] as { session_id: string; left_version_id: string; right_version_id: string };
  const { data: battle, error: battleError } = await db.from("playtest_battles").select("game_id").eq("id", battleId).maybeSingle();
  if (battleError || !battle) return reply(res, 404, { error: "Battle not found." });
  try {
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    return reply(res, 201, {
      sessionId: result.session_id, leftVersionId: result.left_version_id, rightVersionId: result.right_version_id,
      leftUrl: createArenaPreviewUrl(battle.game_id, result.left_version_id, expiresAt),
      rightUrl: createArenaPreviewUrl(battle.game_id, result.right_version_id, expiresAt), expiresAt
    });
  } catch (error) {
    console.error("Arena preview capability error", error);
    return reply(res, 503, { error: "Arena preview runtime is not configured." });
  }
}
