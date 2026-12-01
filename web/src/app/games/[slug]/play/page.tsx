import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPlayerPreviewUrl } from "@/lib/preview/token";
import GamePlayer from "./GamePlayer";

export const dynamic = "force-dynamic";

export default async function GamePlayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) notFound();
  const admin = createAdminClient();
  const { data: game } = await admin.from("games").select("id,slug,title,published_version_id")
    .eq("slug", slug).eq("status", "published").not("published_version_id", "is", null).maybeSingle();
  if (!game?.published_version_id) notFound();
  const { data: version } = await admin.from("game_versions").select("id,status,version_number")
    .eq("id", game.published_version_id).eq("game_id", game.id).maybeSingle();
  if (!version || version.status !== "published") notFound();
  if (!process.env.PREVIEW_SIGNING_SECRET || !process.env.APP_BASE_DOMAIN || !process.env.PREVIEW_BASE_DOMAIN) {
    return <main className="site-shell"><p className="notice error">Game runtime is not configured.</p></main>;
  }
  let playUrl: string;
  try {
    playUrl = createPlayerPreviewUrl(game.id, version.id);
  } catch {
    // Invalid or incomplete preview-domain configuration must fail closed
    // without turning the public game page into an unhandled server error.
    return <main className="site-shell"><p className="notice error">Game runtime is not configured.</p></main>;
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let sessionId: string | null = null;
  if (user) {
    const { data } = await admin.rpc("start_game_play_session", { p_player_id: user.id, p_game_id: game.id });
    if (data?.[0]?.session_id) sessionId = data[0].session_id;
  }
  return <main className="site-shell game-player-shell">
    <header className="topbar"><Link className="brand" href="/games"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><div className="game-player-header"><Link href={"/games/" + game.slug}>Game info</Link><Link href="/games">All games</Link><Link href="/loyalty">My progress</Link></div></header>
    <div className="game-player-title"><div><p className="eyebrow">NOW PLAYING · VERSION {version.version_number}</p><h1>{game.title}</h1></div><span className="status-pill status-published">LIVE BUILD</span></div>
    <GamePlayer src={playUrl} sessionId={sessionId} />
  </main>;
}
