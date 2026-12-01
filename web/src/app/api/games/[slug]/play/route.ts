import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPreviewUrl } from "@/lib/preview/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return NextResponse.json({ error: "Invalid game slug." }, { status: 400 });
  if (!process.env.PREVIEW_SIGNING_SECRET || !process.env.PREVIEW_BASE_DOMAIN) return NextResponse.json({ error: "Game runtime is not configured." }, { status: 503 });

  const admin = createAdminClient();
  const { data: game } = await admin.from("games")
    .select("id,published_version_id")
    .eq("slug", slug).eq("status", "published").not("published_version_id", "is", null).maybeSingle();
  if (!game?.published_version_id) return NextResponse.json({ error: "Game is not available." }, { status: 404 });

  const { data: version } = await admin.from("game_versions")
    .select("id,status").eq("id", game.published_version_id).eq("game_id", game.id).maybeSingle();
  if (!version || version.status !== "published") return NextResponse.json({ error: "Published build is not available." }, { status: 404 });

  let sessionId: string | null = null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data, error } = await admin.rpc("start_game_play_session", { p_player_id: user.id, p_game_id: game.id });
    if (!error && data?.[0]?.session_id) sessionId = data[0].session_id;
    else console.warn("Optional play analytics session was not started", error?.message);
  }

  try {
    const expiresAt = Math.floor(Date.now() / 1000) + 1800;
    return NextResponse.json({
      url: createPreviewUrl(game.id, version.id, expiresAt, "player"),
      versionId: version.id,
      sessionId,
      expiresAt
    }, { headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } });
  } catch (error) {
    console.error("Published game capability error", error);
    return NextResponse.json({ error: "Game runtime is not configured." }, { status: 503 });
  }
}
