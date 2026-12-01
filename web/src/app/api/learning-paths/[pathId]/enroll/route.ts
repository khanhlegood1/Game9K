import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ pathId: string }> }) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const { pathId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pathId)) {
    return NextResponse.json({ error: "Invalid learning path ID." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { data, error } = await createAdminClient().rpc("enroll_learning_path", {
    p_player_id: user.id,
    p_path_id: pathId
  });
  if (error || !data) {
    console.error("Learning path enrollment failed", error?.message);
    return NextResponse.json({ error: "This learning path is not available for enrollment." }, { status: 409 });
  }
  return NextResponse.json({ enrollmentId: data }, { headers: { "Cache-Control": "no-store" } });
}
