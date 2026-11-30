"use client";

import { useState } from "react";

type SessionInfo = { sessionId: string; leftUrl: string; rightUrl: string; expiresAt: number };

export function ArenaBattleClient({ battleId }: { battleId: string }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [stage, setStage] = useState<"ready" | "left-ready" | "left-playing" | "right-ready" | "right-playing" | "vote" | "done">("ready");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [message, setMessage] = useState("");
  const [choice, setChoice] = useState("");
  async function request(url: string, body: Record<string, string>) {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
    const result = await response.json() as { error?: string; sessionId?: string; leftUrl?: string; rightUrl?: string; expiresAt?: number };
    if (!response.ok) throw new Error(result.error || "Request failed.");
    return result;
  }
  async function enter() {
    setBusy(true); setMessage("");
    try {
      const result = await request("/api/arena/battles/" + battleId + "/sessions", {});
      if (!result.sessionId || !result.leftUrl || !result.rightUrl || !result.expiresAt) throw new Error("Could not create a playtest session.");
      setSession({ sessionId: result.sessionId, leftUrl: result.leftUrl, rightUrl: result.rightUrl, expiresAt: result.expiresAt });
      setStage("left-ready");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not enter battle."); }
    finally { setBusy(false); }
  }
  async function phase(side: "left" | "right", action: "start" | "complete") {
    if (!session) return;
    setBusy(true); setMessage("");
    try {
      await request("/api/arena/sessions/" + session.sessionId + "/phase", { side, action });
      if (side === "left") setStage(action === "start" ? "left-playing" : "right-ready");
      else setStage(action === "start" ? "right-playing" : "vote");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not record play phase."); }
    finally { setBusy(false); }
  }
  async function vote(value: "left" | "right" | "tie" | "neither") {
    if (!session) return;
    setBusy(true); setMessage("");
    try {
      await request("/api/arena/sessions/" + session.sessionId + "/vote", { choice: value, feedback });
      setChoice(value); setStage("done");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Vote could not be submitted."); }
    finally { setBusy(false); }
  }
  return (
    <section className="arena-session">
      {stage === "ready" ? <div className="arena-intro"><span className="arena-mark">A/B</span><h2>Try both builds. Then decide.</h2><p>You&apos;ll see the two builds in a randomized order. Play each one for at least five seconds before voting. Your identity is not shown to other players.</p><button className="button primary" disabled={busy} onClick={enter}>{busy ? "Preparing session…" : "Enter playtest →"}</button></div> : null}
      {stage === "left-ready" ? <div className="arena-stage"><p className="eyebrow">BUILD 1 OF 2 · RANDOMIZED SIDE</p><h2>First build</h2><p className="muted-copy">Start when ready. Interact with the game, then finish this round.</p><button className="button primary" disabled={busy} onClick={() => phase("left", "start")}>Start first build →</button></div> : null}
      {stage === "left-playing" && session ? <div className="arena-stage"><div className="arena-stage-heading"><div><p className="eyebrow">BUILD 1 OF 2</p><h2>Play this build</h2></div><button className="button secondary" disabled={busy} onClick={() => phase("left", "complete")}>Finish first build →</button></div><iframe className="arena-game-frame" src={session.leftUrl} title="First anonymous playtest build" sandbox="allow-scripts allow-same-origin allow-pointer-lock" referrerPolicy="no-referrer" allow="fullscreen" /></div> : null}
      {stage === "right-ready" ? <div className="arena-stage"><p className="eyebrow">BUILD 2 OF 2</p><h2>Second build</h2><p className="muted-copy">The second build is now ready. Play it before making your choice.</p><button className="button primary" disabled={busy} onClick={() => phase("right", "start")}>Start second build →</button></div> : null}
      {stage === "right-playing" && session ? <div className="arena-stage"><div className="arena-stage-heading"><div><p className="eyebrow">BUILD 2 OF 2</p><h2>Play this build</h2></div><button className="button secondary" disabled={busy} onClick={() => phase("right", "complete")}>Finish second build →</button></div><iframe className="arena-game-frame" src={session.rightUrl} title="Second anonymous playtest build" sandbox="allow-scripts allow-same-origin allow-pointer-lock" referrerPolicy="no-referrer" allow="fullscreen" /></div> : null}
      {stage === "vote" ? <div className="arena-stage"><p className="eyebrow">FINAL VERDICT</p><h2>Which build was better?</h2><p className="muted-copy">Choose based on gameplay, clarity, performance and overall experience.</p><div className="arena-vote-grid"><button disabled={busy} onClick={() => vote("left")}>First build</button><button disabled={busy} onClick={() => vote("right")}>Second build</button><button disabled={busy} onClick={() => vote("tie")}>Both equally good</button><button disabled={busy} onClick={() => vote("neither")}>Neither</button></div><label className="arena-feedback">Optional feedback<textarea rows={3} maxLength={2000} value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="What worked well? What should improve?" /></label></div> : null}
      {stage === "done" ? <div className="arena-intro"><span className="arena-mark">✓</span><h2>Vote recorded</h2><p>Your anonymous vote: <strong>{choice}</strong>. You can only vote once in this battle.</p></div> : null}
      {message ? <p className="notice error" role="alert">{message}</p> : null}
    </section>
  );
}
