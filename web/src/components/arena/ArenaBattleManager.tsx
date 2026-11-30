"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Battle = { id: string; game_id: string; version_a_number: number; version_b_number: number; vote_count: number; created_at: string };

export function ArenaBattleManager({ gameId }: { gameId: string }) {
  const [battles, setBattles] = useState<Battle[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/arena/battles", { cache: "no-store" }).then(async (response) => {
      const body = await response.json() as { battles?: Battle[]; error?: string };
      if (!response.ok) throw new Error(body.error || "Could not load battles.");
      if (active) setBattles((body.battles || []).filter((battle) => battle.game_id === gameId));
    }).catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "Could not load battles."); });
    return () => { active = false; };
  }, [gameId]);
  async function close(id: string) {
    setBusy(id); setMessage("");
    try {
      const response = await fetch("/api/arena/battles/" + id + "/close", { method: "POST", cache: "no-store" });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not close battle.");
      setBattles((current) => current.filter((battle) => battle.id !== id));
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not close battle."); }
    finally { setBusy(""); }
  }
  return <div className="arena-active-list">
    {battles.length ? battles.map((battle) => <div className="arena-active-row" key={battle.id}>
      <div><strong>V{battle.version_a_number} vs V{battle.version_b_number}</strong><small>{battle.vote_count} votes</small></div>
      <Link className="button secondary" href={"/arena/" + battle.id}>Open</Link>
      <button className="button secondary" type="button" disabled={busy === battle.id} onClick={() => { if (window.confirm("Close this playtest? New sessions and preview access will stop.")) void close(battle.id); }}>{busy === battle.id ? "Closing…" : "Close"}</button>
    </div>) : <p className="muted-copy">No active battles for this game.</p>}
    {message ? <p className="notice error">{message}</p> : null}
  </div>;
}
