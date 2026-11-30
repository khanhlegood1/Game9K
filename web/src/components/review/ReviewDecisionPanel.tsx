"use client";

import { useState } from "react";

const gates = [
  { id: "technical", label: "Technical" },
  { id: "safety", label: "Safety" },
  { id: "learning_quality", label: "Learning quality" }
] as const;

export function ReviewDecisionPanel({ versionId, completedGates = [] }: { versionId: string; completedGates?: string[] }) {
  const remainingGates = gates.filter((item) => !completedGates.includes(item.id));
  const [gate, setGate] = useState<(typeof gates)[number]["id"]>(remainingGates[0]?.id || "technical");
  const [decision, setDecision] = useState("approved");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/review/versions/" + versionId + "/decision", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gate, decision, notes, evidence: {} }), cache: "no-store"
      });
      const body = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw new Error(body.error || "Decision could not be saved.");
      setMessage("Decision recorded. Version status: " + body.status + ". Refreshing…");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Decision could not be saved.");
    } finally { setBusy(false); }
  }
  return (
    <div className="review-decision-panel">
      <div className="form-grid">
        <label>Review gate<select value={gate} onChange={(event) => setGate(event.target.value as typeof gate)} disabled={remainingGates.length === 0}>{remainingGates.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label>Decision<select value={decision} onChange={(event) => setDecision(event.target.value)}><option value="approved">Approve gate</option><option value="changes_requested">Request changes</option><option value="rejected">Reject version</option></select></label>
      </div>
      <label>Reviewer notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={4000} placeholder="Record evidence and rationale…" /></label>
      <button className="button primary" type="button" disabled={busy || remainingGates.length === 0} onClick={submit}>{remainingGates.length === 0 ? "All gates decided" : busy ? "Saving…" : "Record review decision →"}</button>
      {message ? <p className="notice" role="status">{message}</p> : null}
      <p className="muted-copy">Completed gates: {completedGates.length ? completedGates.join(", ") : "none"}. Each gate can be decided once; three approvals are required before publishing.</p>
    </div>
  );
}
