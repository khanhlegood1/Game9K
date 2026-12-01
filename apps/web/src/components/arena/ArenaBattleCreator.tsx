"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Version = { id: string; version_number: number; status: string };

export function ArenaBattleCreator({ gameId, versions }: { gameId: string; versions: Version[] }) {
  const router = useRouter();
  const [a, setA] = useState(versions[0]?.id || "");
  const [b, setB] = useState(versions[1]?.id || "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function create() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/arena/battles", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId, versionAId: a, versionBId: b })
      });
      const result = await response.json() as { battleId?: string; error?: string };
      if (!response.ok || !result.battleId) throw new Error(result.error || "Could not create battle.");
      router.push("/arena/" + result.battleId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create battle.");
    } finally { setBusy(false); }
  }
  if (versions.length < 2) return <p className="muted-copy">Upload and inspect at least two builds to create an A/B playtest.</p>;
  return (
    <div className="arena-create-form">
      <div className="form-grid">
        <label>Build A<select value={a} onChange={(event) => setA(event.target.value)}>{versions.map((v) => <option key={v.id} value={v.id}>Version {v.version_number}</option>)}</select></label>
        <label>Build B<select value={b} onChange={(event) => setB(event.target.value)}>{versions.map((v) => <option key={v.id} value={v.id}>Version {v.version_number}</option>)}</select></label>
      </div>
      <button className="button primary" type="button" disabled={busy || !a || !b || a === b} onClick={create}>{busy ? "Creating battle…" : "Create A/B playtest →"}</button>
      {message ? <p className="notice error">{message}</p> : null}
      <p className="muted-copy">Player identities are hidden from other participants. Each account can cast one vote per battle.</p>
    </div>
  );
}
