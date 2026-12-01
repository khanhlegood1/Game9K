import { writeFile } from "node:fs/promises";

/**
 * Periodically updates a file that the container health check can inspect.
 * A stale file indicates that the worker event loop stopped making progress.
 */
export function startWorkerHeartbeat(filePath, intervalMs = 15_000) {
  let pendingWrite = Promise.resolve();
  const beat = () => {
    pendingWrite = pendingWrite
      .then(() => writeFile(filePath, String(Date.now()) + "\n"))
      .catch(() => {
        // A failed heartbeat intentionally becomes a failed container health check.
      });
  };

  beat();
  const timer = setInterval(beat, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
