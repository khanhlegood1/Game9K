"use client";

import { useState } from "react";

export function VersionReleaseActions({ gameId, versionId, status, changelog }: {
  gameId: string; versionId: string; status: string; changelog?: string | null;
}) {
  const [value, setValue] = useState(changelog || "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run(url: string, body?: Record<string, string>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "POST", cache: "no-store",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Request failed.");
      setMessage("Action completed. Refreshing status…");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="release-actions">
      {status === "preview_ready" ? (
        <>
          <label>Release changelog<textarea value={value} onChange={(event) => setValue(event.target.value)} maxLength={2000} rows={3} placeholder="Describe what changed in this build…" /></label>
          <button className="button primary" type="button" disabled={busy || !value.trim()} onClick={() => run("/api/studio/versions/" + versionId + "/submit", { changelog: value })}>
            {busy ? "Submitting…" : "Submit for review →"}
          </button>
        </>
      ) : null}
      {status === "approved" ? (
        <button className="button primary" type="button" disabled={busy} onClick={() => run("/api/studio/versions/" + versionId + "/publish")}>
          {busy ? "Publishing…" : "Publish approved version →"}
        </button>
      ) : null}
      {status === "superseded" ? (
        <button className="button secondary" type="button" disabled={busy} onClick={() => {
          if (window.confirm("Restore this version as the live public build?")) {
            void run("/api/studio/games/" + gameId + "/rollback", { targetVersionId: versionId });
          }
        }}>
          {busy ? "Rolling back…" : "Restore this version"}
        </button>
      ) : null}
      {message ? <p className="notice" role="status">{message}</p> : null}
    </div>
  );
}
