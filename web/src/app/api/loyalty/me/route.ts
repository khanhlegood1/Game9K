import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: profile }, { data: xpTotal, error: xpError }, { data: activity }, { data: quests }, { data: badges }] = await Promise.all([
    admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    admin.rpc("get_player_loyalty_xp", { p_player_id: user.id }),
    admin.from("daily_activity").select("activity_date,sessions_completed,active_seconds,xp_earned").eq("player_id", user.id).order("activity_date", { ascending: false }).limit(30),
    admin.from("daily_quest_progress").select("quest_id,progress,completed_at,reward_xp,quest_definitions(title,description,target)").eq("player_id", user.id).eq("activity_date", today),
    admin.from("user_badges").select("awarded_at,badge_definitions(title,description)").eq("player_id", user.id).order("awarded_at", { ascending: false })
  ]);
  if (xpError) {
    console.error("Loyalty XP aggregate failed", xpError.message);
    return NextResponse.json({ error: "Loyalty summary is temporarily unavailable." }, { status: 503 });
  }
  const xp = Number(xpTotal ?? 0);
  if (!Number.isSafeInteger(xp) || xp < 0) {
    console.error("Loyalty XP aggregate returned an invalid value");
    return NextResponse.json({ error: "Loyalty summary is temporarily unavailable." }, { status: 503 });
  }
  const level = Math.floor(xp / 100) + 1;
  return NextResponse.json({
    displayName: profile?.display_name || user.email || "Player",
    xp, level, xpIntoLevel: xp % 100, xpToNextLevel: 100 - (xp % 100),
    activity: activity || [], quests: quests || [], badges: badges || []
  }, { headers: { "Cache-Control": "no-store" } });
}
