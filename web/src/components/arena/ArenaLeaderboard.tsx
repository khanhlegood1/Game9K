"use client";

import { useEffect, useState } from "react";

type Ranking = { rank: number; versionId: string; versionNumber?: number; rating: number; ratingLow: number; ratingHigh: number; uncertainty: number; comparisons: number; wins: number; ties: number; losses: number };
export function ArenaLeaderboard({ gameId }: { gameId: string }) {
  const [rankings, setRankings] = useState<Ranking[]>([]);
  const [votes, setVotes] = useState(0);
  const [model, setModel] = useState("");
  const [message, setMessage] = useState("Loading rankings…");
  useEffect(() => {
    let active = true;
    fetch("/api/arena/games/" + gameId + "/leaderboard", { cache: "no-store" }).then(async (response) => {
      const body = await response.json() as { rankings?: Ranking[]; votes?: number; model?: string; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not load rankings.");
      if (active) { setRankings(body.rankings || []); setVotes(body.votes || 0); setModel(body.model || ""); setMessage(""); }
    }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "Could not load rankings."); });
    return () => { active = false; };
  }, [gameId]);
  return <section className="arena-leaderboard"><div className="arena-section-heading"><div><p className="eyebrow">PAIRWISE PREFERENCE MODEL</p><h2>Community ranking</h2></div><span>{votes} votes</span></div>
    {message ? <p className="muted-copy">{message}</p> : !rankings.length ? <p className="muted-copy">No comparisons yet. Start an A/B playtest to collect votes.</p> : <div className="arena-ranking-list">{rankings.map((item) => <div className="arena-ranking-row" key={item.versionId}><strong>#{item.rank}</strong><span>Version {item.versionNumber}</span><b>{item.rating}</b><small>Approx. 95% range {item.ratingLow}–{item.ratingHigh} · {item.comparisons} comparisons · {item.wins} wins · {item.ties} ties · {item.losses} losses</small></div>)}</div>}
    <p className="muted-copy arena-model-note">{model}. “Neither” votes are excluded from pairwise preference fitting; ties contribute half a win to each build. Ratings are relative, not absolute quality scores.</p>
  </section>;
}
