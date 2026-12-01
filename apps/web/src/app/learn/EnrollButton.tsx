"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function EnrollButton({ pathId, enrolled }: { pathId: string; enrolled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function enroll() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/learning-paths/" + pathId + "/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(typeof body.error === "string" ? body.error : "Enrollment failed.");
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enrollment failed.");
    } finally {
      setBusy(false);
    }
  }

  if (enrolled) return <div className="learn-enrolled"><span>✓</span> You are enrolled</div>;
  return <div className="learn-enroll-wrap">
    <button className="button primary learn-enroll-button" onClick={enroll} disabled={busy}>
      {busy ? "Joining..." : "Start this learning path →"}
    </button>
    {error ? <p className="notice error">{error}</p> : null}
  </div>;
}
