import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { sessionId } = await context.params;
  let body: { side?: unknown; action?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  if (!/^[0-9a-f-]{36}$/i.test(sessionId) || !["left", "right"].includes(String(body.side)) || !["start", "complete"].includes(String(body.action))) return NextResponse.json({ error: "Invalid play phase." }, { status: 400 });
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("record_playtest_phase", {
    p_session_id: sessionId, p_player_id: user.id, p_side: body.side, p_action: body.action
  });
  if (error) {
    console.error("Arena phase event failed", error.message);
    return NextResponse.json({ error: "Play phase could not be recorded. Follow the left-then-right test flow." }, { status: 409 });
  }
  return NextResponse.json({ recordedAt: data }, { headers: { "Cache-Control": "no-store" } });
}
