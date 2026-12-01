"use client";

import { useEffect, useRef, useState } from "react";

export default function GamePlayer({ src, sessionId }: { src: string; sessionId: string | null }) {
  const [loaded, setLoaded] = useState(false);
  const cleanupTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!sessionId || !loaded) return;
    const interval = window.setInterval(() => {
      void fetch("/api/play/sessions/" + sessionId + "/heartbeat", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
      }).catch(() => undefined);
    }, 32000);
    return () => window.clearInterval(interval);
  }, [sessionId, loaded]);

  useEffect(() => {
    if (!sessionId) return;
    if (cleanupTimer.current !== null) {
      window.clearTimeout(cleanupTimer.current);
      cleanupTimer.current = null;
    }
    let didEnd = false;
    const endSession = () => {
      if (didEnd) return;
      didEnd = true;
      void fetch("/api/play/sessions/" + sessionId + "/end", {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json" }, body: "{}"
      }).catch(() => undefined);
    };
    window.addEventListener("pagehide", endSession);
    return () => {
      window.removeEventListener("pagehide", endSession);
      cleanupTimer.current = window.setTimeout(endSession, 0);
    };
  }, [sessionId]);

  return <section className="game-player-stage">
    <div className="game-player-toolbar"><span>{loaded ? "Game ready" : "Loading game…"}</span><span>{sessionId ? "Progress tracking on" : "Guest play"}</span></div>
    <iframe className="published-game-frame" src={src} title="GAME9K game player" sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="fullscreen" allowFullScreen onLoad={() => setLoaded(true)} />
    <p className="game-player-note">{sessionId ? "Your platform play time is recorded while this page stays open. XP is calculated by the server after you leave." : "Sign in to track play activity and earn XP. Game content is available to guests."}</p>
  </section>;
}
