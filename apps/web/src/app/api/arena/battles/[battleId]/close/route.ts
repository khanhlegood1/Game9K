import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ battleId: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { battleId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(battleId)) return NextResponse.json({ error: "Invalid battle ID." }, { status: 400 });
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some(({ role }) => role === "developer" || role === "admin")) return NextResponse.json({ error: "Developer access required." }, { status: 403 });
  const { error } = await admin.rpc("close_playtest_battle", { p_battle_id: battleId, p_actor_id: user.id });
  if (error) {
    console.error("Arena battle closure failed", error.message);
    return NextResponse.json({ error: "Battle could not be closed. Only the game owner or an admin can close it." }, { status: 409 });
  }
  return NextResponse.json({ closed: true }, { headers: { "Cache-Control": "no-store" } });
}
