import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateBradleyTerry, type ArenaVote } from "@/lib/arena/ratings";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Invalid game ID." }, { status: 400 });
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data: battles, error: battleError } = await admin.from("playtest_battles").select("id,version_a_id,version_b_id").eq("game_id", gameId);
  if (battleError) return NextResponse.json({ error: "Could not load Arena rankings." }, { status: 500 });
  const battleIds = (battles || []).map((battle) => battle.id);
  const versionIds = Array.from(new Set((battles || []).flatMap((battle) => [battle.version_a_id, battle.version_b_id])));
  if (!battleIds.length) return NextResponse.json({ rankings: [], votes: 0 });
  const [{ data: versions }, { data: votes }, { data: sessions }] = await Promise.all([
    admin.from("game_versions").select("id,version_number,status").in("id", versionIds),
    admin.from("playtest_votes").select("session_id,choice").in("battle_id", battleIds),
    admin.from("playtest_sessions").select("id,left_version_id,right_version_id").in("battle_id", battleIds)
  ]);
  const sessionMap = new Map((sessions || []).map((item) => [item.id, item]));
  const normalized: ArenaVote[] = (votes || []).flatMap((vote) => {
    const play = sessionMap.get(vote.session_id);
    return play ? [{ choice: vote.choice as ArenaVote["choice"], left_version_id: play.left_version_id, right_version_id: play.right_version_id }] : [];
  });
  const ratings = calculateBradleyTerry(versionIds, normalized);
  const versionMap = new Map((versions || []).map((version) => [version.id, version]));
  return NextResponse.json({
    rankings: ratings.map((rating, index) => ({ rank: index + 1, ...rating, versionNumber: versionMap.get(rating.versionId)?.version_number, status: versionMap.get(rating.versionId)?.status })),
    votes: (votes || []).length,
    model: "Bradley–Terry (iterative maximum-likelihood approximation)"
  }, { headers: { "Cache-Control": "no-store" } });
}
