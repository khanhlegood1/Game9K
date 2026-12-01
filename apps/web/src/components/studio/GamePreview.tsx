"use client";

import { useState } from "react";

type PreviewResponse = { url?: string; expiresAt?: number; error?: string };

export function GamePreview({ versionId, versionNumber }: { versionId: string; versionNumber: number }) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function openPreview() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/versions/" + versionId + "/preview", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" }
      });
      const body = await response.json() as PreviewResponse;
      if (!response.ok || !body.url) throw new Error(body.error || "Could not authorize preview.");
      setPreviewUrl(body.url);
      setMessage("Temporary preview access expires in five minutes. Reopen to generate a fresh link.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Preview could not be opened.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="preview-card">
      <div className="preview-card-heading">
        <div>
          <strong>Version {versionNumber}</strong>
          <p className="muted-copy">Inspected build · isolated origin</p>
        </div>
        <button className="button secondary" type="button" onClick={openPreview} disabled={busy}>
          {busy ? "Authorizing…" : previewUrl ? "Refresh preview" : "Open preview →"}
        </button>
      </div>
      {message ? <p className="notice" role="status">{message}</p> : null}
      {previewUrl ? (
        <iframe
          className="game-preview-frame"
          src={previewUrl}
          title={"GAME9K preview version " + versionNumber}
          sandbox="allow-scripts allow-same-origin allow-pointer-lock"
          referrerPolicy="no-referrer"
          allow="fullscreen"
        />
      ) : (
        <div className="preview-placeholder">
          <span>9K</span>
          <p>Preview is isolated from the GAME9K application origin.</p>
        </div>
      )}
    </section>
  );
}
