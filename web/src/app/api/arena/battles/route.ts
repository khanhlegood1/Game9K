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
  const { data: battles, error } = await admin.from("playtest_battles")
    .select("id,game_id,version_a_id,version_b_id,created_at")
    .eq("status", "open").order("created_at", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ error: "Could not load Arena battles." }, { status: 500 });
  const gameIds = Array.from(new Set((battles || []).map((battle) => battle.game_id)));
  const versionIds = Array.from(new Set((battles || []).flatMap((battle) => [battle.version_a_id, battle.version_b_id])));
  const [{ data: games }, { data: versions }, { data: votes }] = await Promise.all([
    gameIds.length ? admin.from("games").select("id,title,slug,category,short_description").in("id", gameIds) : Promise.resolve({ data: [] }),
    versionIds.length ? admin.from("game_versions").select("id,version_number").in("id", versionIds) : Promise.resolve({ data: [] }),
    (battles || []).length ? admin.from("playtest_votes").select("battle_id").in("battle_id", (battles || []).map((battle) => battle.id)) : Promise.resolve({ data: [] })
  ]);
  const gameMap = new Map((games || []).map((game) => [game.id, game]));
  const versionMap = new Map((versions || []).map((version) => [version.id, version.version_number]));
  const countMap = new Map<string, number>();
  for (const vote of votes || []) countMap.set(vote.battle_id, (countMap.get(vote.battle_id) || 0) + 1);
  return NextResponse.json({ battles: (battles || []).flatMap((battle) => {
    const game = gameMap.get(battle.game_id);
    if (!game) return [];
    return [{ ...battle, game, version_a_number: versionMap.get(battle.version_a_id), version_b_number: versionMap.get(battle.version_b_id), vote_count: countMap.get(battle.id) || 0 }];
  }) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  let body: { gameId?: unknown; versionAId?: unknown; versionBId?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (typeof body.gameId !== "string" || !uuid.test(body.gameId) || typeof body.versionAId !== "string" || !uuid.test(body.versionAId) || typeof body.versionBId !== "string" || !uuid.test(body.versionBId) || body.versionAId === body.versionBId) {
    return NextResponse.json({ error: "Choose two distinct valid build versions." }, { status: 400 });
  }
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some(({ role }) => role === "developer" || role === "admin")) return NextResponse.json({ error: "Developer access required." }, { status: 403 });
  const { data, error } = await admin.rpc("create_playtest_battle", {
    p_game_id: body.gameId, p_version_a_id: body.versionAId, p_version_b_id: body.versionBId, p_actor_id: user.id
  });
  if (error) {
    console.error("Arena battle creation failed", error.message);
    return NextResponse.json({ error: "Battle could not be created. Both builds must be inspected and eligible." }, { status: 409 });
  }
  return NextResponse.json({ battleId: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
