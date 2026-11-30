import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { gameId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Invalid game ID." }, { status: 400 });
  let body: { targetVersionId?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  if (typeof body.targetVersionId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.targetVersionId)) return NextResponse.json({ error: "Invalid rollback target." }, { status: 400 });

  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some(({ role }) => role === "developer" || role === "admin")) return NextResponse.json({ error: "Developer access required." }, { status: 403 });
  const { data: game, error: gameError } = await admin.from("games").select("owner_id").eq("id", gameId).maybeSingle();
  if (gameError || !game || (game.owner_id !== user.id && !roles?.some(({ role }) => role === "admin"))) return NextResponse.json({ error: "Game access denied." }, { status: 403 });

  const { data, error } = await admin.rpc("rollback_game_release", {
    p_game_id: gameId, p_target_version_id: body.targetVersionId, p_actor_id: user.id
  });
  if (error) {
    console.error("Release rollback failed", error.message);
    return NextResponse.json({ error: "Rollback target is unavailable or is not a prior published version." }, { status: 409 });
  }
  return NextResponse.json({ publishedVersionId: data }, { headers: { "Cache-Control": "no-store" } });
}
