import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPreviewUrl } from "@/lib/preview/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ versionId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { versionId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(versionId)) {
    return NextResponse.json({ error: "Invalid version ID." }, { status: 400 });
  }
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some(({ role }) => role === "reviewer" || role === "admin")) {
    return NextResponse.json({ error: "Reviewer access required." }, { status: 403 });
  }
  const { data: version, error } = await admin.from("game_versions")
    .select("id,game_id,status").eq("id", versionId).maybeSingle();
  if (error || !version) return NextResponse.json({ error: "Version not found." }, { status: 404 });
  if (version.status !== "in_review") return NextResponse.json({ error: "Version is no longer in review." }, { status: 409 });
  const { data: game, error: gameError } = await admin.from("games")
    .select("id,owner_id").eq("id", version.game_id).maybeSingle();
  if (gameError || !game || game.owner_id === user.id) return NextResponse.json({ error: "Review preview is not allowed." }, { status: 403 });
  try {
    const expiresAt = Math.floor(Date.now() / 1000) + 300;
    return NextResponse.json({ url: createPreviewUrl(game.id, version.id, expiresAt, "reviewer"), expiresAt }, {
      headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" }
    });
  } catch (previewError) {
    console.error("Review preview token error", previewError);
    return NextResponse.json({ error: "Preview runtime is not configured." }, { status: 503 });
  }
}
