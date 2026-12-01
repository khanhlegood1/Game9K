"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Battle = { id: string; game: { title: string; slug: string; category: string; short_description: string }; version_a_number: number; version_b_number: number; vote_count: number; created_at: string };

export function ArenaDiscovery() {
  const [battles, setBattles] = useState<Battle[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/arena/battles", { cache: "no-store" }).then(async (response) => {
      const body = await response.json() as { battles?: Battle[]; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not load battles.");
      if (active) setBattles(body.battles || []);
    }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "Could not load battles."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  if (loading) return <p className="notice">Loading active playtests…</p>;
  if (message) return <p className="notice error">{message}</p>;
  if (!battles.length) return <div className="arena-empty"><span className="arena-mark">A/B</span><h2>No active playtests yet</h2><p>When creators submit two inspected builds to the Arena, they&apos;ll appear here.</p></div>;
  return <div className="arena-battle-grid">{battles.map((battle) => (
    <article className="arena-battle-card" key={battle.id}>
      <p className="eyebrow">{battle.game.category.toUpperCase()} · VERSION BATTLE</p>
      <h2>{battle.game.title}</h2>
      <p className="muted-copy">{battle.game.short_description}</p>
      <div className="arena-versus"><span>V{battle.version_a_number}</span><b>VS</b><span>V{battle.version_b_number}</span></div>
      <div className="arena-card-meta"><span>{battle.vote_count} votes</span><span>Anonymous · one vote</span></div>
      <Link className="button primary" href={"/arena/" + battle.id}>Play both builds →</Link>
    </article>
  ))}</div>;
}
