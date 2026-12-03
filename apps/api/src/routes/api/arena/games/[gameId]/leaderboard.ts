import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, currentUser, param, prepareCors, reply, validWebOrigin, uuid } from "../../../_lib/core";
import { calculateBradleyTerry, type ArenaVote } from "../../../_lib/arena-ratings";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  if (req.method !== "GET") { res.setHeader("Allow", "GET, OPTIONS"); return reply(res, 405, { error: "Method not allowed." }); }
  const gameId = param(req, "gameId");
  if (!gameId || !uuid(gameId)) return reply(res, 400, { error: "Invalid game ID." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const db = admin();
  const { data: battles, error: battleError } = await db.from("playtest_battles").select("id,version_a_id,version_b_id").eq("game_id", gameId);
  if (battleError) return reply(res, 500, { error: "Could not load Arena rankings." });
  const battleIds = (battles || []).map((item: any) => item.id);
  const versionIds = Array.from(new Set((battles || []).flatMap((item: any) => [item.version_a_id, item.version_b_id])));
  if (!battleIds.length) return reply(res, 200, { rankings: [], votes: 0, model: "Bradley–Terry (iterative maximum-likelihood approximation)" });
  const [{ data: versions, error: versionsError }, { data: votes, error: votesError }, { data: sessions, error: sessionsError }] = await Promise.all([
    db.from("game_versions").select("id,version_number,status").in("id", versionIds),
    db.from("playtest_votes").select("session_id,choice").in("battle_id", battleIds),
    db.from("playtest_sessions").select("id,left_version_id,right_version_id").in("battle_id", battleIds)
  ]);
  if (versionsError || votesError || sessionsError) return reply(res, 500, { error: "Could not load Arena ranking details." });
  const sessionMap = new Map((sessions || []).map((item: any) => [item.id, item]));
  const normalized: ArenaVote[] = (votes || []).flatMap((vote: any) => {
    const play: any = sessionMap.get(vote.session_id);
    return play ? [{ choice: vote.choice as ArenaVote["choice"], left_version_id: play.left_version_id, right_version_id: play.right_version_id }] : [];
  });
  const ratings = calculateBradleyTerry(versionIds, normalized);
  const versionMap = new Map((versions || []).map((item: any) => [item.id, item]));
  return reply(res, 200, {
    rankings: ratings.map((rating, index) => ({ rank: index + 1, ...rating, versionNumber: (versionMap.get(rating.versionId) as any)?.version_number, status: (versionMap.get(rating.versionId) as any)?.status })),
    votes: (votes || []).length,
    model: "Bradley–Terry (iterative maximum-likelihood approximation)"
  });
}
