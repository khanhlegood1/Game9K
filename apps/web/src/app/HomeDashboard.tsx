"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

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

const viToEn: Record<string, string> = {
  "Đăng nhập ↗": "Sign in ↗",
  "Chơi để khám phá.": "Play to explore.",
  "Học để bứt phá.": "Learn to go further.",
  "Khám phá những trò chơi được tuyển chọn để rèn tư duy, khoa học, ngôn ngữ và khả năng sáng tạo. Mỗi lượt chơi là một bước tiến mới.": "Discover curated games that build reasoning, science, language and creativity. Every session is a step forward.",
  "Khám phá lộ trình ↗": "Explore learning paths ↗",
  "Mở thư viện game": "Explore game library",
  "Kỹ năng tư duy": "Critical thinking",
  "Học qua trải nghiệm": "Learn by experience",
  "Tiến bộ mỗi ngày": "Make progress every day",
  "Game đã xuất bản": "Published games",
  "Lĩnh vực học tập": "Learning categories",
  "Khám phá thư viện GAME9K": "Explore the GAME9K library",
  "Chỉ hiển thị game đã qua quy trình duyệt và có phiên bản live.": "Only reviewed games with a live version are shown.",
  "Tất cả game →": "All games →",
  "Tất cả": "All",
  "⌕  Tìm game, kỹ năng...": "⌕  Search games or skills...",
  "Tìm game": "Search games",
  "Chưa có game phù hợp": "No matching games yet",
  "Hãy thử từ khóa hoặc lĩnh vực khác. Game mới sẽ xuất hiện sau khi được duyệt.": "Try another keyword or category. New games appear after review.",
  "Học theo lộ trình, không chỉ chơi ngẫu nhiên.": "Learn with a path, not at random.",
  "Chọn mục tiêu học tập và phát triển kỹ năng qua từng bước.": "Set a learning goal and build skills one step at a time.",
  "Xem learning paths →": "View learning paths →",
  "Learning paths.": "Learning paths.",
  "Không chỉ chơi nhiều game hơn. Hãy xây dựng một hành trình có mục tiêu, từ kiến thức nền tảng đến kỹ năng ứng dụng.": "Go beyond playing more games. Follow a purposeful journey from foundational knowledge to practical skills.",
  "Lộ trình đang được chuẩn bị": "Learning paths are being prepared",
  "Các learning path đã xuất bản sẽ xuất hiện tại đây.": "Published learning paths will appear here.",
  "Khám phá game": "Explore games",
  "Theo dõi tiến độ của bạn.": "Track your progress.",
  "Xem các lộ trình đã đăng ký và những bước tiếp theo.": "See your enrolled paths and what comes next.",
  "My learning →": "My learning →",
  "Mỗi ngày một": "A little progress",
  "tiến bộ.": "every day.",
  "XP, nhiệm vụ và thành tích được ghi nhận từ hoạt động hợp lệ trên GAME9K.": "XP, quests and achievements are earned through eligible activity on GAME9K.",
  "Đăng nhập để xem hồ sơ": "Sign in to view your profile",
  "Tiến trình, XP, streak và badge được gắn với tài khoản người chơi của bạn.": "Your progress, XP, streaks and badges are linked to your player account.",
  "Đăng nhập GAME9K →": "Sign in to GAME9K →",
  "Ngày streak": "Day streak",
  "Chi tiết Loyalty →": "Loyalty details →",
  "Hoàn thành hoạt động trên GAME9K.": "Complete activities on GAME9K.",
  "Hoàn thành": "Completed",
  "Đang thực hiện": "In progress",
  "Nhiệm vụ hằng ngày sẽ xuất hiện khi tài khoản có hoạt động đủ điều kiện.": "Daily quests appear when your account has eligible activity.",
  "Chưa có badge. Hãy tham gia các game đã xuất bản để bắt đầu hành trình.": "No badges yet. Play published games to start your journey.",
  "Đang tải hồ sơ Loyalty…": "Loading your Loyalty profile…",
  "Build the": "Build the",
  "next level.": "next level.",
  "Khám phá chương trình phát triển game gắn với phiên bản cụ thể, deliverables và milestone có thể kiểm chứng.": "Explore game development programs with version-specific deliverables and verifiable milestones.",
  "Mở Launchpad →": "Open Launchpad →",
  "Đang nhận đóng góp": "Open for contributions",
  "Chưa có chương trình được xuất bản": "No published programs yet",
  "Launchpad sẽ hiển thị các chương trình và milestone sau khi được đội ngũ GAME9K công bố.": "Launchpad programs and milestones will appear here when published by the GAME9K team.",
  "Xem chương trình": "View program",
  "Launchpad hiện ghi nhận milestone, bằng chứng đóng góp và quy trình đánh giá. Không có ví lưu ký, phát hành token, cam kết lợi nhuận hoặc thanh toán trong MVP.": "Launchpad currently tracks milestones, contribution evidence and review workflows. The MVP does not include custodial wallets, token issuance, profit promises or payments.",
  "Developer": "Developer",
  "Studio.": "Studio.",
  "Quản lý game, upload build, kiểm tra chất lượng, nhận feedback và phát hành phiên bản theo quy trình review.": "Manage games, upload builds, run quality checks, receive feedback and release versions through review.",
  "Build safely. Release with trust.": "Build safely. Release with trust.",
  "Mỗi bản build được lưu thành phiên bản riêng. Bản live không bị ghi đè trong khi version mới đang được kiểm tra.": "Every build is stored as a separate version. The live build stays untouched while a new version is being reviewed.",
  "Upload ZIP vào quarantine": "Upload ZIP to quarantine",
  "Technical validation & malware scan": "Technical validation & malware scan",
  "Isolated preview & content review": "Isolated preview & content review",
  "Community playtest & feedback": "Community playtest & feedback",
  "Approve and publish version": "Approve and publish version",
  "Sẵn sàng quản lý game của bạn?": "Ready to manage your games?",
  "Developer tools chỉ khả dụng với tài khoản đã được phê duyệt.": "Developer tools are available to approved accounts only.",
  "Mở Developer Studio →": "Open Developer Studio →",
  "Toán học": "Math",
  "Khoa học": "Science",
  "Ngôn ngữ": "Language",
  "Tư duy": "Logic",
  "Lịch sử": "History",
  "Sáng tạo": "Creativity",
  "Lập trình": "Coding",
  "Không gian": "Space",
  "Mọi lứa tuổi": "All ages",
  "Trò chơi giáo dục được tuyển chọn bởi GAME9K.": "An educational game curated by GAME9K.",

  "Hồ sơ người chơi": "Player profile",
  "Mở menu": "Open menu"
};

const categoryStyles: Record<string, { className: string; icon: string; label: string }> = {
  math: { className: "math", icon: "M", label: "Toán học" },
  mathematics: { className: "math", icon: "M", label: "Toán học" },
  science: { className: "science", icon: "S", label: "Khoa học" },
  language: { className: "language", icon: "L", label: "Ngôn ngữ" },
  logic: { className: "logic", icon: "T", label: "Tư duy" },
  history: { className: "history", icon: "H", label: "Lịch sử" },
  creative: { className: "creative", icon: "C", label: "Sáng tạo" },
  coding: { className: "coding", icon: "D", label: "Lập trình" },
  space: { className: "space", icon: "X", label: "Không gian" }
};

function categoryFor(value: string) {
  const key = value.toLowerCase();
  return categoryStyles[key] ?? { className: "logic", icon: "G", label: value };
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
  const [language, setLanguage] = useState<"vi" | "en">("vi");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [loyalty, setLoyalty] = useState<LoyaltySummary | null>(null);
  const [loyaltyError, setLoyaltyError] = useState("");
  const loyaltyRequestInFlight = useRef(false);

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
    let frame = 0;
    try {
      const saved = window.localStorage.getItem("game9k-language");
      if (saved === "vi" || saved === "en") {
        frame = window.requestAnimationFrame(() => setLanguage(saved));
      }
    } catch {
      // Language selection still works for this session when storage is unavailable.
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const root = document.querySelector(".dashboard-shell");
    if (!root) return;
    document.documentElement.lang = language;
    const dictionary = language === "en"
      ? viToEn
      : Object.fromEntries(Object.entries(viToEn).map(([vi, en]) => [en, vi]));
    const translate = () => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (!parent || parent.closest("[data-no-translate]")) continue;
        const value = node.nodeValue ?? "";
        const trimmed = value.trim();
        const replacement = dictionary[trimmed];
        if (replacement && replacement !== trimmed) node.nodeValue = value.replace(trimmed, replacement);
      }
      root.querySelectorAll<HTMLElement>("input[placeholder], [aria-label], [title]").forEach((element) => {
        if (element.closest("[data-no-translate]")) return;
        for (const attribute of ["placeholder", "aria-label", "title"] as const) {
          const value = element.getAttribute(attribute);
          if (value && dictionary[value] && dictionary[value] !== value) element.setAttribute(attribute, dictionary[value]);
        }
      });
    };
    translate();
    const observer = new MutationObserver(translate);
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "aria-label", "title"] });
    return () => observer.disconnect();
  }, [language]);

  useEffect(() => {
    if (activePage !== "loyalty" || !viewer.authenticated || loyalty || loyaltyRequestInFlight.current) return;
    loyaltyRequestInFlight.current = true;
    fetch("/api/loyalty/me", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Không thể tải dữ liệu Loyalty.");
        setLoyalty(payload as LoyaltySummary);
      })
      .catch((error: unknown) => {
        setLoyaltyError(error instanceof Error ? error.message : "Không thể tải dữ liệu Loyalty.");
      })
      .finally(() => { loyaltyRequestInFlight.current = false; });
  }, [activePage, viewer.authenticated, loyalty]);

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

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/" aria-label={language === "vi" ? "GAME9K trang chủ" : "GAME9K home"}><span className="brand-mark">9K</span><span>GAME<span className="mint">9K</span></span></Link>
        <button className="dashboard-mobile-menu" type="button" aria-label="Mở menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen((open) => !open)}>☰</button>
        <nav className={mobileOpen ? "dashboard-nav is-open" : "dashboard-nav"} aria-label={language === "vi" ? "Điều hướng chính" : "Main navigation"}>
          {pages.map((page) => {
            const viLabels: Record<PageKey, string> = {
              play: "CHƠI",
              learn: "HỌC",
              loyalty: "THÀNH TÍCH",
              launchpad: "BỆ PHÓNG",
              studio: "NHÀ SÁNG TẠO"
            };
            return <button type="button" key={page.id} className={activePage === page.id ? "is-active" : ""} onClick={() => navigate(page.id)}>{language === "vi" ? viLabels[page.id] : page.label}</button>;
          })}
        </nav>
        <div className="dashboard-userbar">
          <button
            className="dashboard-language-toggle"
            type="button"
            data-no-translate
            aria-label={language === "vi" ? "Switch to English" : "Chuyển sang Tiếng Việt"}
            onClick={() => {
              const next = language === "vi" ? "en" : "vi";
              setLanguage(next);
              try { window.localStorage.setItem("game9k-language", next); } catch { /* session-only fallback */ }
              window.dispatchEvent(new CustomEvent("game9k-language-change", { detail: next }));
            }}
          >
            <span className={language === "vi" ? "is-selected" : ""}>VI</span>
            <span aria-hidden="true">/</span>
            <span className={language === "en" ? "is-selected" : ""}>EN</span>
          </button>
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
            <div className="dashboard-float-card float-one"><b>Kỹ năng tư duy</b><small>Logic · K1 Know</small></div>
            <div className="dashboard-float-card float-two"><b>Học qua trải nghiệm</b><small>Curated game sessions</small></div>
            <div className="dashboard-float-card float-three"><b>Tiến bộ mỗi ngày</b><small>Know · Kinship · Kreate</small></div>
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
        {!viewer.authenticated ? <div className="dashboard-empty"><b>✦</b><h3>Đăng nhập để xem hồ sơ</h3><p>Tiến trình, XP, streak và badge được gắn với tài khoản người chơi của bạn.</p><Link className="dashboard-button primary" href="/login">Đăng nhập GAME9K →</Link></div> : loyaltyError ? <p className="dashboard-notice is-error">{loyaltyError}</p> : loyalty ? <div className="dashboard-loyalty">
          <div className="dashboard-level-card"><div className="dashboard-level-main"><div className="dashboard-level-icon">K{Math.min(loyalty.level, 9)}</div><div><span className="dashboard-pill">LEVEL {loyalty.level}</span><h2>{loyalty.displayName}</h2><p>{loyalty.xp.toLocaleString("en-US")} total XP</p></div></div><div className="dashboard-xp-track"><span style={{ width: loyalty.xpIntoLevel + "%" }} /></div><small><span>{loyalty.xpIntoLevel} / 100 XP</span><span>{loyalty.xpToNextLevel} XP để lên cấp</span></small></div>
          <div className="dashboard-stats loyalty-stats"><article><strong>{loyalty.xp.toLocaleString("en-US")}</strong><span>Total XP</span></article><article><strong>{streakFrom(loyalty.activity)}</strong><span>Ngày streak</span></article><article><strong>{loyalty.badges.length}</strong><span>Badges</span></article><article><strong>{loyalty.activity.reduce((sum, item) => sum + item.sessions_completed, 0)}</strong><span>Play sessions</span></article></div>
          <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">TODAY</p><h2>Daily quests</h2></div><Link className="dashboard-text-link" href="/loyalty">Chi tiết Loyalty →</Link></div>
          {loyalty.quests.length ? <div className="dashboard-quest-list">{loyalty.quests.map((quest) => { const definition = quest.quest_definitions; const target = Math.max(1, definition?.target ?? 1); const progress = Math.min(quest.progress, target); return <article key={quest.quest_id}><div><b>{definition?.title ?? "Daily quest"}</b><p>{definition?.description ?? "Hoàn thành hoạt động trên GAME9K."}</p></div><span>+{quest.reward_xp} XP</span><div className="dashboard-xp-track"><span style={{ width: Math.round(progress / target * 100) + "%" }} /></div><small>{progress} / {target} · {quest.completed_at ? "Hoàn thành" : "Đang thực hiện"}</small></article>; })}</div> : <p className="dashboard-notice">Nhiệm vụ hằng ngày sẽ xuất hiện khi tài khoản có hoạt động đủ điều kiện.</p>}
          <div className="dashboard-section-heading"><div><p className="dashboard-eyebrow">ACHIEVEMENTS</p><h2>Badge collection</h2></div></div>
          {loyalty.badges.length ? <div className="dashboard-badge-grid">{loyalty.badges.slice(0, 8).map((badge, index) => <article key={badge.awarded_at + index}><span>✦</span><b>{badge.badge_definitions?.title ?? "Achievement"}</b><small>{badge.badge_definitions?.description ?? "A GAME9K milestone."}</small></article>)}</div> : <p className="dashboard-notice">Chưa có badge. Hãy tham gia các game đã xuất bản để bắt đầu hành trình.</p>}
        </div> : <p className="dashboard-notice">Đang tải hồ sơ Loyalty…</p>}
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
