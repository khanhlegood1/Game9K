import { rename, writeFile } from "node:fs/promises";

/**
 * Refreshes the local container liveness file and optionally reports a
 * service heartbeat. Remote reporting is best-effort; local liveness remains
 * independent so a temporary Supabase outage does not stop ZIP processing.
 */
export function startWorkerHeartbeat(filePath, intervalMs = 15_000, onBeat) {
  let pendingWrite = Promise.resolve();
  let callbackInFlight = false;
  let pendingCallback = Promise.resolve();
  const beat = () => {
    pendingWrite = pendingWrite
      .then(async () => {
        const temporaryPath = filePath + ".tmp";
        await writeFile(temporaryPath, String(Date.now()) + "\n", { mode: 0o600 });
        await rename(temporaryPath, filePath);
      })
      .catch(() => {
        // A failed local heartbeat intentionally becomes a failed container health check.
      });

    if (typeof onBeat === "function" && !callbackInFlight) {
      callbackInFlight = true;
      pendingCallback = Promise.resolve()
        .then(() => onBeat())
        .catch(() => {
          // Remote telemetry is best-effort and must not crash the worker.
        })
        .finally(() => { callbackInFlight = false; });
    }
  };

  beat();
  const timer = setInterval(beat, intervalMs);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await Promise.all([pendingWrite, pendingCallback]);
  };
}
