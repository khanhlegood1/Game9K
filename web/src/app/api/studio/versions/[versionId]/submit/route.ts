import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ versionId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const { versionId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(versionId)) return NextResponse.json({ error: "Invalid version ID." }, { status: 400 });

  let body: { changelog?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const changelog = typeof body.changelog === "string" ? body.changelog.trim() : "";
  if (changelog.length < 1 || changelog.length > 2000) {
    return NextResponse.json({ error: "Changelog must contain 1–2,000 characters." }, { status: 400 });
  }

  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const admin = createAdminClient();
  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some(({ role }) => role === "developer" || role === "admin")) {
    return NextResponse.json({ error: "Developer access required." }, { status: 403 });
  }
  const { data: version, error: versionError } = await admin.from("game_versions").select("id,game_id,status").eq("id", versionId).maybeSingle();
  if (versionError || !version) return NextResponse.json({ error: "Version not found." }, { status: 404 });
  const { data: game, error: gameError } = await admin.from("games").select("id,owner_id").eq("id", version.game_id).maybeSingle();
  if (gameError || !game || (game.owner_id !== user.id && !roles?.some(({ role }) => role === "admin"))) {
    return NextResponse.json({ error: "Game access denied." }, { status: 403 });
  }

  const { data, error } = await admin.rpc("submit_game_version_for_review", {
    p_version_id: versionId, p_actor_id: user.id, p_changelog: changelog
  });
  if (error) {
    console.error("Version submission failed", error.message);
    return NextResponse.json({ error: "Version could not be submitted for review." }, { status: 409 });
  }
  return NextResponse.json({ status: data }, { headers: { "Cache-Control": "no-store" } });
}
