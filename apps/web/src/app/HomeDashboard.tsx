"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Game = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  ageRating: string;
  objectives: string[];
};

type LearningPath = {
  id: string;
  slug: string;
  title: string;
  description: string;
  topic: string;
  level: string;
  steps: number;
};

type LaunchpadProgram = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  milestones: number;
  openMilestones: number;
};

type LoyaltySummary = {
  displayName: string;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpToNextLevel: number;
  activity: { activity_date: string; sessions_completed: number; active_seconds: number; xp_earned: number }[];
  quests: {
    quest_id: string;
    progress: number;
    completed_at: string | null;
    reward_xp: number;
    quest_definitions: { title: string; description: string; target: number } | null;
  }[];
  badges: { awarded_at: string; badge_definitions: { title: string; description: string } | null }[];
};

type PageKey = "play" | "learn" | "loyalty" | "launchpad" | "studio";

const pages: { id: PageKey; label: string }[] = [
  { id: "play", label: "PLAY" },
  { id: "learn", label: "LEARN" },
  { id: "loyalty", label: "LOYALTY" },
  { id: "launchpad", label: "LAUNCHPAD" },
  { id: "studio", label: "STUDIO" }
];

const categoryStyles: Record<string, { className: string; icon: string; label: string }> = {
  math: { className: "math", icon: "🔢", label: "TOÁN HỌC" },
  mathematics: { className: "math", icon: "🔢", label: "TOÁN HỌC" },
  science: { className: "science", icon: "🔬", label: "KHOA HỌC" },
  language: { className: "language", icon: "📚", label: "NGÔN NGỮ" },
  logic: { className: "logic", icon: "🧩", label: "TƯ DUY" },
  history: { className: "history", icon: "🏛️", label: "LỊCH SỬ" },
  creative: { className: "creative", icon: "🎨", label: "SÁNG TẠO" },
  coding: { className: "coding", icon: "💻", label: "LẬP TRÌNH" },
  space: { className: "space", icon: "🪐", label: "KHÔNG GIAN" }
};

function categoryFor(value: string) {
  const key = value.toLowerCase();
  return categoryStyles[key] ?? { className: "logic", icon: "🎮", label: value.toUpperCase() };
}

function streakFrom(activity: LoyaltySummary["activity"]) {
  const activeDates = new Set(activity.filter((item) => item.sessions_completed > 0).map((item) => item.activity_date));
  const cursor = new Date();
  const today = cursor.toISOString().slice(0, 10);
  if (!activeDates.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (activeDates.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export default function HomeDashboard({
  games,
  learningPaths,
  launchpadPrograms,
  viewer
}: {
  games: Game[];
  learningPaths: LearningPath[];
  launchpadPrograms: LaunchpadProgram[];
  viewer: { authenticated: boolean; name: string };
}) {
  const [activePage, setActivePage] = useState<PageKey>("play");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [loyalty, setLoyalty] = useState<LoyaltySummary | null>(null);
  const [loyaltyError, setLoyaltyError] = useState("");
  const [loyaltyLoading, setLoyaltyLoading] = useState(false);

  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash.slice(1) as PageKey;
      if (pages.some((page) => page.id === hash)) setActivePage(hash);
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  useEffect(() => {
    if (activePage !== "loyalty" || !viewer.authenticated || loyalty || loyaltyLoading) return;
    let active = true;
    setLoyaltyLoading(true);
    fetch("/api/loyalty/me", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Không thể tải dữ liệu Loyalty.");
        if (active) setLoyalty(payload as LoyaltySummary);
      })
      .catch((error: unknown) => {
        if (active) setLoyaltyError(error instanceof Error ? error.message : "Không thể tải dữ liệu Loyalty.");
      })
      .finally(() => { if (active) setLoyaltyLoading(false); });
    return () => { active = false; };
  }, [activePage, viewer.authenticated, loyalty, loyaltyLoading]);

  const categories = useMemo(
    () => ["all", ...Array.from(new Set(games.map((game) => game.category))).sort((a, b) => a.localeCompare(b))],
    [games]
  );
  const filteredGames = useMemo(() => games.filter((game) => {
    const haystack = [game.title, game.description, game.category, ...game.objectives].join(" ").toLowerCase();
    return (category === "all" || game.category === category) && haystack.includes(search.trim().toLowerCase());
  }), [games, category, search]);

  function navigate(page: PageKey) {
    setActivePage(page);
    setMobileOpen(false);
    window.history.replaceState(null, "", "#" + page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function GameCard({ game, index }: { game: Game; index: number }) {
    const style = categoryFor(game.category);
    return (
      <Link className="dashboard-game-card" href={"/games/" + game.slug}>
        <div className={"dashboard-poster poster-" + style.className}>
          <span className="dashboard-poster-label">{style.label}</span>
          <span className="dashboard-poster-symbol">{style.icon}</span>
          <span className="dashboard-poster-rank">GAME9K SELECT · {String(index + 1).padStart(2, "0")}</span>
        </div>
        <div className="dashboard-card-body">
          <h3>{game.title}</h3>
          <p>{game.description || "Trò chơi giáo dục được tuyển chọn bởi GAME9K."}</p>
          <div className="dashboard-card-meta"><span>{game.ageRating || "Mọi lứa tuổi"}</span><span>{game.category}</span></div>
          {game.objectives.length ? <div className="dashboard-objectives">{game.objectives.slice(0, 2).map((item) => <span key={item}>{item}</span>)}</div> : null}
          <span className="dashboard-card-link">Khám phá game <b>→</b></span>
        </div>
      </Link>
    );
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/" aria-label="GAME9K trang chủ"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <button className="dashboard-mobile-menu" type="button" aria-label="Mở menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen((open) => !open)}>☰</button>
        <nav className={mobileOpen ? "dashboard-nav is-open" : "dashboard-nav"} aria-label="Điều hướng chính">
          {pages.map((page) => <button type="button" key={page.id} className={activePage === page.id ? "is-active" : ""} onClick={() => navigate(page.id)}>{page.label}</button>)}
        </nav>
        <div className="dashboard-userbar">
          {viewer.authenticated ? <><span className="dashboard-user-name">{viewer.name}</span><Link className="dashboard-avatar" href="/loyalty" aria-label="Hồ sơ người chơi">{viewer.name.slice(0, 1).toUpperCase()}</Link></> : <Link className="dashboard-signin" href="/login">Đăng nhập ↗</Link>}
        </div>
      </header>

      {activePage === "play" ? <section className="dashboard-page">
        <div className="dashboard-hero">
          <div className="dashboard-hero-copy">
            <p className="dashboard-eyebrow">K1 · KNOW / LEARN THROUGH PLAY</p>
            <h1>Chơi để khám phá.<br /><span>Học để bứt phá.</span></h1>
            <p>Khám phá những trò chơi được tuyển chọn để rèn tư duy, khoa học, ngôn ngữ và khả năng sáng tạo. Mỗi lượt chơi là một bước tiến mới.</p>
            <div className="dashboard-actions"><button className="dashboard-button primary" type="button" onClick={() => navigate("learn")}>Khám phá lộ trình ↗</button><Link className="dashboard-button secondary" href="/games">Mở thư viện game</Link></div>
          </div>
          <div className="dashboard-hero-art" aria-hidden="true">
            <div className="dashboard-orbit"><span /></div>
            <div className="dashboard-float-card float-one">🧠 <b>Kỹ năng tư duy</b><small>Logic · K1 KNOW</small></div>
            <div className="dashboard-float-card float-two">✦ <b>Học qua trải nghiệm</b><small>Curated game sessions</small></div>
            <div className="dashboard-float-card float-three">🌱 <b>Tiến bộ mỗi ngày</b><small>KNOW · KINSHIP · KREATE</small></div>
          </div>
        </div>

        <div className="dashboard-stats">
          <article><strong>{games.length}</strong><span>Game đã xuất bản</span></article>
          <article><strong>{categories.length - 1}</strong><span>Lĩnh vực học tập</span></article>
          <article><strong>{learningPaths.length}</strong><span>Learning paths</span></article>
          <article><strong>{launchpadPrograms.length}</strong><span>Launchpad programs</span></article>
        </div>

        <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">CURATED FOR CURIOUS MINDS</p><h2>Khám phá thư viện GAME9K</h2><p>Chỉ hiển thị game đã qua quy trình duyệt và có phiên bản live.</p></div><Link href="/games" className="dashboard-text-link">Tất cả game →</Link></div>
        <div className="dashboard-filters">
          {categories.map((item) => <button type="button" key={item} className={category === item ? "is-active" : ""} onClick={() => setCategory(item)}>{item === "all" ? "Tất cả" : item}</button>)}
          <input aria-label="Tìm game" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="⌕  Tìm game, kỹ năng..." />
        </div>
        {filteredGames.length ? <div className="dashboard-game-grid">{filteredGames.slice(0, 8).map((game, index) => <GameCard game={game} index={index} key={game.id} />)}</div> : <div className="dashboard-empty"><b>9K</b><h3>Chưa có game phù hợp</h3><p>Hãy thử từ khóa hoặc lĩnh vực khác. Game mới sẽ xuất hiện sau khi được duyệt.</p></div>}
        <div className="dashboard-bottom-cta"><div><p className="dashboard-eyebrow">READY TO LEVEL UP?</p><h2>Học theo lộ trình, không chỉ chơi ngẫu nhiên.</h2><p>Chọn mục tiêu học tập và phát triển kỹ năng qua từng bước.</p></div><button className="dashboard-button primary" type="button" onClick={() => navigate("learn")}>Xem learning paths →</button></div>
      </section> : null}

      {activePage === "learn" ? <section className="dashboard-page">
        <div className="dashboard-page-heading"><p className="dashboard-eyebrow">K1 · KNOW</p><h1>Learning <span>paths.</span></h1><p>Không chỉ chơi nhiều game hơn. Hãy xây dựng một hành trình có mục tiêu, từ kiến thức nền tảng đến kỹ năng ứng dụng.</p></div>
        {learningPaths.length ? <div className="dashboard-path-grid">{learningPaths.map((path, index) => {
          const style = categoryFor(path.topic);
          return <Link className="dashboard-path-card" href={"/learn/" + path.slug} key={path.id}><div className={"dashboard-path-art poster-" + style.className}><span>{path.topic.toUpperCase()}</span><b>{String(index + 1).padStart(2, "0")}</b><small>{path.steps} STEPS</small></div><div><span className="dashboard-path-level">{path.level.replaceAll("-", " ")}</span><h2>{path.title}</h2><p>{path.description}</p><span className="dashboard-card-link">Bắt đầu hành trình <b>→</b></span></div></Link>;
        })}</div> : <div className="dashboard-empty"><b>K1</b><h3>Lộ trình đang được chuẩn bị</h3><p>Các learning path đã xuất bản sẽ xuất hiện tại đây.</p><Link href="/games" className="dashboard-button secondary">Khám phá game</Link></div>}
        <div className="dashboard-bottom-cta"><div><p className="dashboard-eyebrow">MY LEARNING</p><h2>Theo dõi tiến độ của bạn.</h2><p>Xem các lộ trình đã đăng ký và những bước tiếp theo.</p></div><Link className="dashboard-button primary" href="/learn/me">My learning →</Link></div>
      </section> : null}

      {activePage === "loyalty" ? <section className="dashboard-page">
        <div className="dashboard-page-heading"><p className="dashboard-eyebrow">K2 · KINSHIP / PLAYER JOURNEY</p><h1>Mỗi ngày một <span>tiến bộ.</span></h1><p>XP, nhiệm vụ và thành tích được ghi nhận từ hoạt động hợp lệ trên GAME9K.</p></div>
        {!viewer.authenticated ? <div className="dashboard-empty"><b>✦</b><h3>Đăng nhập để xem hồ sơ</h3><p>Tiến trình, XP, streak và badge được gắn với tài khoản người chơi của bạn.</p><Link className="dashboard-button primary" href="/login">Đăng nhập GAME9K →</Link></div> : loyaltyLoading ? <p className="dashboard-notice">Đang tải hồ sơ Loyalty…</p> : loyaltyError ? <p className="dashboard-notice is-error">{loyaltyError}</p> : loyalty ? <div className="dashboard-loyalty">
          <div className="dashboard-level-card"><div className="dashboard-level-main"><div className="dashboard-level-icon">K{Math.min(loyalty.level, 9)}</div><div><span className="dashboard-pill">LEVEL {loyalty.level}</span><h2>{loyalty.displayName}</h2><p>{loyalty.xp.toLocaleString("en-US")} total XP</p></div></div><div className="dashboard-xp-track"><span style={{ width: loyalty.xpIntoLevel + "%" }} /></div><small><span>{loyalty.xpIntoLevel} / 100 XP</span><span>{loyalty.xpToNextLevel} XP để lên cấp</span></small></div>
          <div className="dashboard-stats loyalty-stats"><article><strong>{loyalty.xp.toLocaleString("en-US")}</strong><span>Total XP</span></article><article><strong>{streakFrom(loyalty.activity)}</strong><span>Ngày streak</span></article><article><strong>{loyalty.badges.length}</strong><span>Badges</span></article><article><strong>{loyalty.activity.reduce((sum, item) => sum + item.sessions_completed, 0)}</strong><span>Play sessions</span></article></div>
          <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">TODAY</p><h2>Daily quests</h2></div><Link className="dashboard-text-link" href="/loyalty">Chi tiết Loyalty →</Link></div>
          {loyalty.quests.length ? <div className="dashboard-quest-list">{loyalty.quests.map((quest) => { const definition = quest.quest_definitions; const target = Math.max(1, definition?.target ?? 1); const progress = Math.min(quest.progress, target); return <article key={quest.quest_id}><div><b>{definition?.title ?? "Daily quest"}</b><p>{definition?.description ?? "Hoàn thành hoạt động trên GAME9K."}</p></div><span>+{quest.reward_xp} XP</span><div className="dashboard-xp-track"><span style={{ width: Math.round(progress / target * 100) + "%" }} /></div><small>{progress} / {target} · {quest.completed_at ? "Hoàn thành" : "Đang thực hiện"}</small></article>; })}</div> : <p className="dashboard-notice">Nhiệm vụ hằng ngày sẽ xuất hiện khi tài khoản có hoạt động đủ điều kiện.</p>}
          <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">ACHIEVEMENTS</p><h2>Badge collection</h2></div></div>
          {loyalty.badges.length ? <div className="dashboard-badge-grid">{loyalty.badges.slice(0, 8).map((badge, index) => <article key={badge.awarded_at + index}><span>✦</span><b>{badge.badge_definitions?.title ?? "Achievement"}</b><small>{badge.badge_definitions?.description ?? "A GAME9K milestone."}</small></article>)}</div> : <p className="dashboard-notice">Chưa có badge. Hãy tham gia các game đã xuất bản để bắt đầu hành trình.</p>}
        </div> : <p className="dashboard-notice">Không thể tải dữ liệu Loyalty.</p>}
      </section> : null}

      {activePage === "launchpad" ? <section className="dashboard-page">
        <div className="dashboard-page-heading"><p className="dashboard-eyebrow">K3 · KREATE / VERSION-BASED PROGRAMS</p><h1>Build the <span>next level.</span></h1><p>Khám phá chương trình phát triển game gắn với phiên bản cụ thể, deliverables và milestone có thể kiểm chứng.</p><Link className="dashboard-button secondary" href="/launchpad">Mở Launchpad →</Link></div>
        <div className="dashboard-stats"><article><strong>{launchpadPrograms.length}</strong><span>Published programs</span></article><article><strong>{launchpadPrograms.reduce((sum, program) => sum + program.milestones, 0)}</strong><span>Milestones</span></article><article><strong>{launchpadPrograms.reduce((sum, program) => sum + program.openMilestones, 0)}</strong><span>Đang nhận đóng góp</span></article><article><strong>Version-based</strong><span>Review & evidence</span></article></div>
        {launchpadPrograms.length ? <div className="dashboard-program-grid">{launchpadPrograms.map((program, index) => <article key={program.id}><div className={"dashboard-program-art program-art-" + (index % 3)}><span>ROUND {String(index + 1).padStart(2, "0")}</span><b>9K</b></div><div className="dashboard-program-body"><span className="dashboard-pill">{program.openMilestones} MILESTONES OPEN</span><h2>{program.title}</h2><p>{program.summary}</p><small>{program.milestones} milestones · version-bound delivery</small><Link href="/launchpad" className="dashboard-card-link">Xem chương trình <b>→</b></Link></div></article>)}</div> : <div className="dashboard-empty"><b>K3</b><h3>Chưa có chương trình được xuất bản</h3><p>Launchpad sẽ hiển thị các chương trình và milestone sau khi được đội ngũ GAME9K công bố.</p></div>}
        <p className="dashboard-disclaimer">Launchpad hiện ghi nhận milestone, bằng chứng đóng góp và quy trình đánh giá. Không có ví lưu ký, phát hành token, cam kết lợi nhuận hoặc thanh toán trong MVP.</p>
      </section> : null}

      {activePage === "studio" ? <section className="dashboard-page">
        <div className="dashboard-page-heading"><p className="dashboard-eyebrow">CREATOR WORKSPACE · K3 KREATE</p><h1>Developer <span>Studio.</span></h1><p>Quản lý game, upload build, kiểm tra chất lượng, nhận feedback và phát hành phiên bản theo quy trình review.</p></div>
        <div className="dashboard-studio-hero"><div><span className="dashboard-pill">IMMUTABLE BUILDS · REVIEW FIRST</span><h2>Build safely. Release with trust.</h2><p>Mỗi bản build được lưu thành phiên bản riêng. Bản live không bị ghi đè trong khi version mới đang được kiểm tra.</p></div><div className="dashboard-studio-mark">9K</div></div>
        <div className="dashboard-pipeline">{["Upload ZIP vào quarantine", "Technical validation & malware scan", "Isolated preview & content review", "Community playtest & feedback", "Approve and publish version"].map((step, index) => <div key={step}><span>{String(index + 1).padStart(2, "0")}</span><b>{step}</b></div>)}</div>
        <div className="dashboard-bottom-cta"><div><p className="dashboard-eyebrow">CREATOR ACCOUNT</p><h2>Sẵn sàng quản lý game của bạn?</h2><p>Developer tools chỉ khả dụng với tài khoản đã được phê duyệt.</p></div><Link className="dashboard-button primary" href="/studio">Mở Developer Studio →</Link></div>
      </section> : null}

      <footer className="dashboard-footer"><Link className="brand" href="/"><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link><span>Learn through Play. Play to Create. Create the Future.</span></footer>
    </main>
  );
}
