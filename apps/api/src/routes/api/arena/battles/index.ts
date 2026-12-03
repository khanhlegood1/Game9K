import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, body, currentUser, prepareCors, reply, validWebOrigin, uuid } from "../../_lib/core";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (!validWebOrigin(req)) return reply(res, 403, { error: "Invalid request origin." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const db = admin();

  if (req.method === "GET") {
    const { data: battles, error } = await db.from("playtest_battles")
      .select("id,game_id,version_a_id,version_b_id,created_at")
      .eq("status", "open").order("created_at", { ascending: false }).limit(50);
    if (error) return reply(res, 500, { error: "Could not load Arena battles." });
    const gameIds = Array.from(new Set((battles || []).map((item: any) => item.game_id)));
    const versionIds = Array.from(new Set((battles || []).flatMap((item: any) => [item.version_a_id, item.version_b_id])));
    const battleIds = (battles || []).map((item: any) => item.id);
    const [{ data: games, error: gamesError }, { data: versions, error: versionsError }, { data: votes, error: votesError }] = await Promise.all([
      gameIds.length ? db.from("games").select("id,title,slug,category,short_description").in("id", gameIds) : Promise.resolve({ data: [], error: null }),
      versionIds.length ? db.from("game_versions").select("id,version_number").in("id", versionIds) : Promise.resolve({ data: [], error: null }),
      battleIds.length ? db.from("playtest_votes").select("battle_id").in("battle_id", battleIds) : Promise.resolve({ data: [], error: null })
    ]);
    if (gamesError || versionsError || votesError) return reply(res, 500, { error: "Could not load Arena battle details." });
    const gameMap = new Map((games || []).map((item: any) => [item.id, item]));
    const versionMap = new Map((versions || []).map((item: any) => [item.id, item.version_number]));
    const countMap = new Map<string, number>();
    for (const vote of votes || []) countMap.set(vote.battle_id, (countMap.get(vote.battle_id) || 0) + 1);
    return reply(res, 200, { battles: (battles || []).flatMap((battle: any) => {
      const game = gameMap.get(battle.game_id);
      return game ? [{ ...battle, game, version_a_number: versionMap.get(battle.version_a_id), version_b_number: versionMap.get(battle.version_b_id), vote_count: countMap.get(battle.id) || 0 }] : [];
    }) });
  }

  if (req.method === "POST") {
    const input = body<{ gameId?: unknown; versionAId?: unknown; versionBId?: unknown }>(req);
    if (!input || typeof input.gameId !== "string" || !uuid(input.gameId) || typeof input.versionAId !== "string" || !uuid(input.versionAId) || typeof input.versionBId !== "string" || !uuid(input.versionBId) || input.versionAId === input.versionBId) {
      return reply(res, 400, { error: "Choose two distinct valid build versions." });
    }
    const { data: roles, error: roleError } = await db.from("user_roles").select("role").eq("user_id", user.id);
    if (roleError || !roles?.some((item: any) => item.role === "developer" || item.role === "admin")) return reply(res, 403, { error: "Developer access required." });
    const { data, error } = await db.rpc("create_playtest_battle", {
      p_game_id: input.gameId, p_version_a_id: input.versionAId, p_version_b_id: input.versionBId, p_actor_id: user.id
    });
    if (error) {
      console.error("Arena battle creation failed", error.message);
      return reply(res, 409, { error: "Battle could not be created. Both builds must be inspected and eligible." });
    }
    return reply(res, 201, { battleId: data });
  }
  res.setHeader("Allow", "GET, POST, OPTIONS");
  return reply(res, 405, { error: "Method not allowed." });
}
