"use client";

import { useState } from "react";

type UploadIntent = {
  versionId: string;
  versionNumber: number;
  uploadUrl: string;
  requiredHeaders: Record<string, string>;
};

export function GameBuildUploader({ gameId, disabled = false }: { gameId: string; disabled?: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function upload() {
    if (!file || busy) return;
    setBusy(true);
    setStatus("Preparing secure upload…");
    try {
      const intentResponse = await fetch("/api/studio/games/" + gameId + "/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, size: file.size })
      });
      const intentBody = await intentResponse.json();
      if (!intentResponse.ok) throw new Error(intentBody.error || "Could not start upload.");
      const intent = intentBody as UploadIntent;

      setStatus("Uploading ZIP to private quarantine storage…");
      const uploadResponse = await fetch(intent.uploadUrl, {
        method: "PUT",
        headers: intent.requiredHeaders,
        body: file
      });
      if (!uploadResponse.ok) throw new Error("R2 upload failed (" + uploadResponse.status + ").");

      setStatus("Verifying uploaded file…");
      const completeResponse = await fetch("/api/studio/versions/" + intent.versionId + "/complete", { method: "POST" });
      const completeBody = await completeResponse.json();
      if (!completeResponse.ok) throw new Error(completeBody.error || "Could not verify upload.");

      setStatus("Version " + intent.versionNumber + " uploaded. It is waiting for archive inspection; it is not public.");
      setFile(null);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="version-placeholder">
      <p className="eyebrow">HTML5 BUILD · PRIVATE QUARANTINE</p>
      <h2>Upload a game build</h2>
      <p className="muted-copy">Upload a ZIP (1–100 MiB). The archive must contain index.html at its root. New versions do not replace the live build.</p>
      <label className="upload-file-label">Game ZIP
        <input type="file" accept=".zip,application/zip" disabled={disabled || busy}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <button className="button primary" type="button" disabled={disabled || busy || !file} onClick={upload}>
        {busy ? "Uploading…" : "Upload new version →"}
      </button>
      {status ? <p className="notice" role="status">{status}</p> : null}
      {disabled ? <p className="muted-copy">Only draft or rejected games can accept a new build.</p> : null}
    </section>
  );
}
