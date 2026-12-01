import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ versionId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const { versionId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(versionId)) return NextResponse.json({ error: "Invalid version ID." }, { status: 400 });

  let body: { gate?: unknown; decision?: unknown; notes?: unknown; evidence?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const gates = ["technical", "safety", "learning_quality"];
  const decisions = ["approved", "rejected", "changes_requested"];
  if (typeof body.gate !== "string" || !gates.includes(body.gate) ||
      typeof body.decision !== "string" || !decisions.includes(body.decision) ||
      (body.notes !== undefined && typeof body.notes !== "string") ||
      (body.evidence !== undefined && (typeof body.evidence !== "object" || body.evidence === null || Array.isArray(body.evidence)))) {
    return NextResponse.json({ error: "Invalid review decision." }, { status: 400 });
  }
  const notes = typeof body.notes === "string" ? body.notes : "";
  if (notes.length > 4000) return NextResponse.json({ error: "Review notes are too long." }, { status: 400 });

  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const admin = createAdminClient();
  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
  if (roleError || !roles?.some(({ role }) => role === "reviewer" || role === "admin")) {
    return NextResponse.json({ error: "Reviewer access required." }, { status: 403 });
  }

  const { data, error } = await admin.rpc("record_game_version_review", {
    p_version_id: versionId, p_reviewer_id: user.id, p_gate: body.gate,
    p_decision: body.decision, p_notes: notes, p_evidence: body.evidence ?? {}
  });
  if (error) {
    console.error("Review decision failed", error.message);
    return NextResponse.json({ error: "Review decision could not be recorded. Check whether the version is still in review and this gate is undecided." }, { status: 409 });
  }
  return NextResponse.json({ status: data }, { headers: { "Cache-Control": "no-store" } });
}
