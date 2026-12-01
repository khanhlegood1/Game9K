import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, currentUser, prepareCors, reply } from "../../_lib/core";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (prepareCors(req, res)) return;
  if (req.method !== "GET") return reply(res, 405, { error: "Method not allowed." });
  const user = await currentUser(req);
  if (!user) return reply(res, 401, { error: "Authentication required." });
  const db = admin(), today = new Date().toISOString().slice(0, 10);
  const [{ data: profile }, { data: xpTotal, error: xpError }, { data: activity }, { data: quests }, { data: badges }] = await Promise.all([
    db.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    db.rpc("get_player_loyalty_xp", { p_player_id: user.id }),
    db.from("daily_activity").select("activity_date,sessions_completed,active_seconds,xp_earned").eq("player_id", user.id).order("activity_date", { ascending: false }).limit(30),
    db.from("daily_quest_progress").select("quest_id,progress,completed_at,reward_xp,quest_definitions(title,description,target)").eq("player_id", user.id).eq("activity_date", today),
    db.from("user_badges").select("awarded_at,badge_definitions(title,description)").eq("player_id", user.id).order("awarded_at", { ascending: false })
  ]);
  if (xpError) { console.error("Loyalty XP aggregate failed", xpError.message); return reply(res, 503, { error: "Loyalty summary is temporarily unavailable." }); }
  const xp = Number(xpTotal ?? 0);
  if (!Number.isSafeInteger(xp) || xp < 0) return reply(res, 503, { error: "Loyalty summary is temporarily unavailable." });
  return reply(res, 200, { displayName: profile?.display_name || user.email || "Player", xp, level: Math.floor(xp / 100) + 1, xpIntoLevel: xp % 100, xpToNextLevel: 100 - xp % 100, activity: activity || [], quests: quests || [], badges: badges || [] });
}
