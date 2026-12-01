import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPreviewUrl } from "@/lib/preview/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ battleId: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { battleId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(battleId)) return NextResponse.json({ error: "Invalid battle ID." }, { status: 400 });
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to enter the Arena." }, { status: 401 });
  if (!process.env.PREVIEW_SIGNING_SECRET || !process.env.PREVIEW_BASE_DOMAIN) return NextResponse.json({ error: "Arena preview runtime is not configured." }, { status: 503 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("start_playtest_session", { p_battle_id: battleId, p_player_id: user.id });
  if (error || !data?.[0]) {
    return NextResponse.json({ error: error?.message === "already_participated" ? "You have already used your vote in this battle." : "This battle is unavailable or you have already participated." }, { status: 409 });
  }
  const result = data[0] as { session_id: string; left_version_id: string; right_version_id: string };
  const { data: battle } = await admin.from("playtest_battles").select("game_id").eq("id", battleId).maybeSingle();
  if (!battle) return NextResponse.json({ error: "Battle not found." }, { status: 404 });
  try {
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    return NextResponse.json({
      sessionId: result.session_id,
      leftVersionId: result.left_version_id,
      rightVersionId: result.right_version_id,
      leftUrl: createPreviewUrl(battle.game_id, result.left_version_id, expiresAt, "arena"),
      rightUrl: createPreviewUrl(battle.game_id, result.right_version_id, expiresAt, "arena"),
      expiresAt
    }, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
  } catch (previewError) {
    console.error("Arena preview capability error", previewError);
    return NextResponse.json({ error: "Arena preview runtime is not configured." }, { status: 503 });
  }
}
