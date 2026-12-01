import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPreviewUrl } from "@/lib/preview/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ versionId: string }> }) {
  try {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) {
      return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }

    const { versionId } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(versionId)) {
      return NextResponse.json({ error: "Invalid version ID." }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    const { data: roles, error: roleError } = await supabase.from("user_roles")
      .select("role").eq("user_id", user.id);
    if (roleError || !roles?.some(({ role }) => role === "developer" || role === "admin")) {
      return NextResponse.json({ error: "Approved developer access required." }, { status: 403 });
    }

    const admin = createAdminClient();
    const { data: version, error: versionError } = await admin.from("game_versions")
      .select("id,game_id,status").eq("id", versionId).maybeSingle();
    if (versionError || !version) return NextResponse.json({ error: "Version not found." }, { status: 404 });
    if (version.status !== "preview_ready") {
      return NextResponse.json({ error: "Only inspected preview-ready versions can be previewed." }, { status: 409 });
    }

    const { data: game, error: gameError } = await admin.from("games")
      .select("id,owner_id").eq("id", version.game_id).maybeSingle();
    if (gameError || !game || game.owner_id !== user.id) {
      return NextResponse.json({ error: "Not allowed to preview this game." }, { status: 403 });
    }

    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    const previewUrl = createPreviewUrl(game.id, version.id, expiresAt);
    return NextResponse.json(
      { url: previewUrl, expiresAt },
      { headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" } }
    );
  } catch (error) {
    console.error("Preview token error", error);
    return NextResponse.json({ error: "Preview runtime is not configured." }, { status: 503 });
  }
}
