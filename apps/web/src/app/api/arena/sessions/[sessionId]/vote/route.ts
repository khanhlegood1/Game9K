import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { sessionId } = await context.params;
  let body: { choice?: unknown; feedback?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  if (!/^[0-9a-f-]{36}$/i.test(sessionId) || !["left", "right", "tie", "neither"].includes(String(body.choice)) || (body.feedback !== undefined && typeof body.feedback !== "string") || (typeof body.feedback === "string" && body.feedback.length > 2000)) {
    return NextResponse.json({ error: "Invalid vote or feedback." }, { status: 400 });
  }
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("record_playtest_vote", {
    p_session_id: sessionId, p_player_id: user.id, p_choice: body.choice, p_feedback: body.feedback || ""
  });
  if (error) {
    console.error("Arena vote failed", error.message);
    return NextResponse.json({ error: "Both builds must be played before one final vote can be submitted." }, { status: 409 });
  }
  return NextResponse.json({ voteId: data, accepted: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
