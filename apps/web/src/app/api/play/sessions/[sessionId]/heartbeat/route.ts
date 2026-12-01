import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { sessionId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)) return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { data, error } = await createAdminClient().rpc("heartbeat_game_play_session", { p_player_id: user.id, p_session_id: sessionId });
  if (error) {
    const tooSoon = error.message.includes("heartbeat_too_soon");
    return NextResponse.json({ error: tooSoon ? "Heartbeat received too soon." : "Play session is no longer active." }, { status: tooSoon ? 429 : 409 });
  }
  return NextResponse.json({ recordedAt: data }, { headers: { "Cache-Control": "no-store" } });
}
