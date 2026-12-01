"use client";

import { useEffect, useRef, useState } from "react";

export default function GamePlayer({ src, sessionId }: { src: string; sessionId: string | null }) {
  const [loaded, setLoaded] = useState(false);
  const [ended, setEnded] = useState(false);
  const endedRef = useRef(false);
  useEffect(() => {
    if (!sessionId) return;
    let interval: ReturnType<typeof setInterval> | undefined;
    const endSession = () => {
      if (endedRef.current) return;
      endedRef.current = true;
      setEnded(true);
      void fetch("/api/play/sessions/" + sessionId + "/end", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
    };
    const startHeartbeat = () => {
      if (interval) clearInterval(interval);
      interval = setInterval(() => {
        void fetch("/api/play/sessions/" + sessionId + "/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
      }, 32000);
    };
    if (loaded) startHeartbeat();
    window.addEventListener("pagehide", endSession);
    return () => {
      if (interval) clearInterval(interval);
      window.removeEventListener("pagehide", endSession);
      endSession();
    };
  }, [sessionId, loaded]);

  return <section className="game-player-stage">
    <div className="game-player-toolbar"><span>{loaded ? "Game ready" : "Loading game…"}</span><span>{sessionId ? ended ? "Session ended" : "Progress tracking on" : "Guest play"}</span></div>
    <iframe className="published-game-frame" src={src} title="GAME9K game player" sandbox="allow-scripts allow-same-origin allow-pointer-lock" allow="fullscreen" allowFullScreen onLoad={() => setLoaded(true)} />
    <p className="game-player-note">{sessionId ? "Your platform play time is recorded while this page stays open. XP is calculated by the server after you leave." : "Sign in to track play activity and earn XP. Game content is available to guests."}</p>
  </section>;
}
