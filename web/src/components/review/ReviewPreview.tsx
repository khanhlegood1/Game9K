"use client";

import { useState } from "react";

export function ReviewPreview({ versionId }: { versionId: string }) {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function open() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/review/versions/" + versionId + "/preview", {
        method: "POST",
        cache: "no-store"
      });
      const body = await response.json() as { url?: string; error?: string };
      if (!response.ok || !body.url) throw new Error(body.error || "Preview unavailable.");
      setUrl(body.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Preview unavailable.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="preview-card">
      <button className="button secondary" type="button" disabled={busy} onClick={open}>
        {busy ? "Authorizing…" : url ? "Refresh review preview" : "Open review preview →"}
      </button>
      {message ? <p className="notice error">{message}</p> : null}
      {url ? (
        <iframe
          className="game-preview-frame"
          src={url}
          title="GAME9K reviewer preview"
          sandbox="allow-scripts allow-same-origin allow-pointer-lock"
          referrerPolicy="no-referrer"
          allow="fullscreen"
        />
      ) : null}
    </section>
  );
}
