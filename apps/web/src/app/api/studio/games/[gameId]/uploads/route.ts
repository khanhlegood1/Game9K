import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPresignedPutUrl } from "@/lib/r2";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

export async function POST(request: Request, context: { params: Promise<{ gameId: string }> }) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  try {
    const { gameId } = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(gameId)) return NextResponse.json({ error: "Invalid game ID." }, { status: 400 });

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    const { data: roles, error: roleError } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
    if (roleError || !roles?.some(({ role }) => role === "developer" || role === "admin")) {
      return NextResponse.json({ error: "Approved developer access required." }, { status: 403 });
    }

    const { data: game, error: gameError } = await supabase.from("games").select("id,status")
      .eq("id", gameId).eq("owner_id", user.id).maybeSingle();
    if (gameError || !game || !["draft", "rejected", "published"].includes(game.status)) {
      return NextResponse.json({ error: "Game not found or not accepting a new build." }, { status: 404 });
    }

    let body: { filename?: unknown; size?: unknown };
    try {
      body = await request.json() as { filename?: unknown; size?: unknown };
    } catch {
      return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
    }

    if (typeof body.filename !== "string" || typeof body.size !== "number"
      || !Number.isSafeInteger(body.size) || body.size < 1 || body.size > MAX_UPLOAD_BYTES
      || body.filename.length < 5 || body.filename.length > 255 || !/\.zip$/i.test(body.filename)
      || /[\/\\\u0000-\u001f]/.test(body.filename)) {
      return NextResponse.json({ error: "Choose a ZIP file between 1 byte and 100 MiB." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: quotaRows, error: quotaError } = await admin.rpc("consume_game_upload_quota", {
      p_owner_id: user.id
    });
    const quota = Array.isArray(quotaRows) ? quotaRows[0] : null;
    if (quotaError || !quota) {
      console.error("consume_game_upload_quota failed", quotaError?.message);
      return NextResponse.json({ error: "Upload service is temporarily unavailable." }, { status: 503 });
    }
    if (!quota.allowed) {
      return NextResponse.json({
        error: quota.reason === "pending_upload_limit"
          ? "You already have the maximum number of pending uploads."
          : "Upload rate limit reached. Please try again later.",
        code: quota.reason,
        retryAfterSeconds: quota.retry_after_seconds
      }, {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(quota.retry_after_seconds)
        }
      });
    }

    const { data: rawIntent, error } = await admin.rpc("create_game_upload_intent", {
      p_game_id: gameId,
      p_owner_id: user.id,
      p_original_filename: body.filename,
      p_expected_size_bytes: body.size
    }).single();
    if (error || !rawIntent) {
      console.error("create_game_upload_intent failed", error?.message);
      return NextResponse.json({ error: "Could not create upload intent." }, { status: 409 });
    }

    const data = rawIntent as unknown as { version_id: string; version_number: number; object_key: string; expires_at: string };
    let uploadUrl: string;
    try {
      uploadUrl = await createPresignedPutUrl(data.object_key);
    } catch (signError) {
      await admin.from("game_versions").update({ status: "quarantined" })
        .eq("id", data.version_id).eq("status", "upload_pending");
      throw signError;
    }

    return NextResponse.json({
      versionId: data.version_id,
      versionNumber: data.version_number,
      uploadUrl,
      expiresAt: data.expires_at,
      requiredHeaders: { "Content-Type": "application/zip" }
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Upload intent error", error);
    return NextResponse.json({ error: "Upload service is not configured or temporarily unavailable." }, { status: 503 });
  }
}
