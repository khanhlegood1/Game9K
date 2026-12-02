import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { headR2Object } from "@/lib/r2";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ versionId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  try {
    const { versionId } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(versionId)) return NextResponse.json({ error: "Invalid version ID." }, { status: 400 });

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    const admin = createAdminClient();
    const { data: version, error } = await admin.from("game_versions")
      .select("id,game_id,status,original_object_key,upload_expected_size_bytes,upload_expires_at,upload_completed_at")
      .eq("id", versionId).maybeSingle();
    if (error || !version) return NextResponse.json({ error: "Upload version not found." }, { status: 404 });

    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
    if (!roles?.some(({ role }) => role === "developer" || role === "admin")) {
      return NextResponse.json({ error: "Approved developer access required." }, { status: 403 });
    }
    const { data: game } = await supabase.from("games").select("id")
      .eq("id", version.game_id).eq("owner_id", user.id).maybeSingle();
    if (!game) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    if (version.status === "uploaded") return NextResponse.json({ ok: true, status: "uploaded", versionId });
    if (version.status !== "upload_pending") return NextResponse.json({ error: "Upload is not pending." }, { status: 409 });
    if (!version.upload_expires_at || Date.parse(version.upload_expires_at) < Date.now()) {
      await admin.from("game_versions").update({ status: "quarantined" }).eq("id", versionId).eq("status", "upload_pending");
      return NextResponse.json({ error: "Upload intent expired. Start a new upload." }, { status: 410 });
    }

    const object = await headR2Object(version.original_object_key);
    if (!object.exists || object.size !== version.upload_expected_size_bytes) {
      if (object.exists) await admin.from("game_versions").update({
        status: "quarantined",
        scan_report: { reason: "uploaded_size_mismatch", expected: version.upload_expected_size_bytes, actual: object.size }
      }).eq("id", versionId).eq("status", "upload_pending");
      return NextResponse.json({ error: "Uploaded file is missing or its size does not match." }, { status: 422 });
    }

    // The row lock makes concurrent completion requests converge on one uploaded state.
    const finalizeRpc = admin.rpc.bind(admin) as unknown as (
      functionName: string,
      args: { p_version_id: string }
    ) => {
      maybeSingle: () => Promise<{
        data: { final_status: string; already_completed: boolean } | null;
        error: { message: string } | null;
      }>;
    };
    const { data: finalized, error: finalizeError } = await finalizeRpc(
      "finalize_game_upload",
      { p_version_id: versionId }
    ).maybeSingle();
    if (finalizeError || !finalized || finalized.final_status !== "uploaded") {
      return NextResponse.json({ error: "Could not finalize upload." }, { status: 409 });
    }
    return NextResponse.json({
      ok: true,
      status: "uploaded",
      versionId,
      alreadyCompleted: finalized.already_completed
    });
  } catch (error) {
    console.error("Upload completion error", error);
    return NextResponse.json({ error: "Could not verify the uploaded object." }, { status: 503 });
  }
}
