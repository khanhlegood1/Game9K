"use client";

import { useEffect, useState } from "react";

type Quest = { quest_id: string; progress: number; completed_at: string | null; reward_xp: number; quest_definitions: { title: string; description: string; target: number } | null };
type Badge = { awarded_at: string; badge_definitions: { title: string; description: string } | null };
type Activity = { activity_date: string; sessions_completed: number; active_seconds: number; xp_earned: number };
type Summary = { displayName: string; xp: number; level: number; xpIntoLevel: number; xpToNextLevel: number; activity: Activity[]; quests: Quest[]; badges: Badge[] };

export default function LoyaltyDashboard() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/loyalty/me", { cache: "no-store" }).then(async (response) => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load loyalty data.");
      if (active) setData(payload as Summary);
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load loyalty data."); });
    return () => { active = false; };
  }, []);

  if (error) return <p className="notice error">{error}</p>;
  if (!data) return <p className="notice">Loading your progress…</p>;
  const activeSeconds = data.activity.reduce((sum, item) => sum + item.active_seconds, 0);
  const streak = (() => {
    const dates = new Set(data.activity.filter((item) => item.sessions_completed > 0).map((item) => item.activity_date));
    const cursor = new Date();
    if (!dates.has(cursor.toISOString().slice(0, 10))) cursor.setUTCDate(cursor.getUTCDate() - 1);
    let count = 0;
    while (dates.has(cursor.toISOString().slice(0, 10))) { count += 1; cursor.setUTCDate(cursor.getUTCDate() - 1); }
    return count;
  })();
  return <div className="loyalty-dashboard">
    <section className="loyalty-summary">
      <div><p className="eyebrow">WELCOME BACK</p><h2>{data.displayName}</h2><p className="muted-copy">Level {data.level} · {data.xp} total XP</p></div>
      <div className="xp-progress"><div className="xp-progress-label"><strong>{data.xpIntoLevel} / 100 XP</strong><span>{data.xpToNextLevel} XP to next level</span></div><div className="xp-track"><span style={{ width: data.xpIntoLevel + "%" }} /></div></div>
    </section>
    <section className="loyalty-stat-grid">
      <article><span className="eyebrow">TOTAL XP</span><strong>{data.xp}</strong><small>Lifetime earned</small></article>
      <article><span className="eyebrow">ACTIVE TIME</span><strong>{Math.floor(activeSeconds / 3600)}h {Math.floor((activeSeconds % 3600) / 60)}m</strong><small>Last 30 recorded days</small></article>
      <article><span className="eyebrow">STREAK</span><strong>{streak} days</strong><small>Consecutive UTC activity days</small></article>
      <article><span className="eyebrow">BADGES</span><strong>{data.badges.length}</strong><small>Achievements unlocked</small></article>
    </section>
    <section className="loyalty-section">
      <div className="loyalty-section-heading"><div><p className="eyebrow">TODAY</p><h2>Daily quests</h2></div><span className="muted-copy">{data.quests.filter((quest) => quest.completed_at).length} / {data.quests.length} complete</span></div>
      {data.quests.length ? <div className="loyalty-card-grid">{data.quests.map((quest) => {
        const definition = quest.quest_definitions;
        const target = definition?.target ?? 1;
        const progress = Math.min(quest.progress, target);
        return <article className="loyalty-card" key={quest.quest_id}><div className="loyalty-card-top"><strong>{definition?.title ?? quest.quest_id}</strong><span className={quest.completed_at ? "status-pill status-published" : "status-pill"}>{quest.completed_at ? "Complete" : "In progress"}</span></div><p>{definition?.description}</p><div className="xp-track"><span style={{ width: Math.round(progress / target * 100) + "%" }} /></div><small>{progress} / {target} · {quest.reward_xp} XP earned</small></article>;
      })}</div> : <p className="notice">Your daily quests appear after your first eligible play session.</p>}
    </section>
    <section className="loyalty-section">
      <div className="loyalty-section-heading"><div><p className="eyebrow">ACHIEVEMENTS</p><h2>Badge collection</h2></div></div>
      {data.badges.length ? <div className="loyalty-card-grid">{data.badges.map((badge, index) => <article className="loyalty-card badge-card" key={badge.awarded_at + index}><span className="badge-emblem">✦</span><strong>{badge.badge_definitions?.title ?? "Achievement"}</strong><p>{badge.badge_definitions?.description ?? "A GAME9K milestone."}</p><small>Earned {new Date(badge.awarded_at).toLocaleDateString()}</small></article>)}</div> : <p className="notice">No badges yet. Play eligible published games to start your collection.</p>}
    </section>
    <section className="loyalty-section">
      <div className="loyalty-section-heading"><div><p className="eyebrow">RECENT ACTIVITY</p><h2>Play history</h2></div></div>
      {data.activity.length ? <div className="activity-list">{data.activity.slice(0, 10).map((item) => <div className="activity-row" key={item.activity_date}><strong>{new Date(item.activity_date + "T00:00:00Z").toLocaleDateString()}</strong><span>{item.sessions_completed} sessions</span><span>{Math.floor(item.active_seconds / 60)} min</span><span>+{item.xp_earned} XP</span></div>)}</div> : <p className="notice">Your validated play activity will appear here.</p>}
    </section>
    <p className="loyalty-disclaimer">XP and quests in this early release measure server-timed platform activity. They do not certify learning mastery or prove active attention.</p>
  </div>;
}
