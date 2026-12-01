import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  let body: { gameId?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (typeof body.gameId !== "string" || !uuid.test(body.gameId)) return NextResponse.json({ error: "Invalid game ID." }, { status: 400 });
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to track play progress." }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("start_game_play_session", { p_player_id: user.id, p_game_id: body.gameId });
  if (error || !data?.[0]) {
    console.error("Play session start failed", error?.message);
    return NextResponse.json({ error: "This game is not currently available to play." }, { status: 409 });
  }
  return NextResponse.json({ sessionId: data[0].session_id, versionId: data[0].version_id, heartbeatIntervalSeconds: 30 }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
