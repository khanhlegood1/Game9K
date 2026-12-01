import { rename, writeFile } from "node:fs/promises";

/**
 * Periodically updates a file that the container health check can inspect.
 * A stale file indicates that the worker event loop stopped making progress.
 */
export function startWorkerHeartbeat(filePath, intervalMs = 15_000) {
  let pendingWrite = Promise.resolve();
  const beat = () => {
    pendingWrite = pendingWrite
      .then(async () => {
        const temporaryPath = filePath + ".tmp";
        await writeFile(temporaryPath, String(Date.now()) + "\n", { mode: 0o600 });
        await rename(temporaryPath, filePath);
      })
      .catch(() => {
        // A failed heartbeat intentionally becomes a failed container health check.
      });
  };

  beat();
  const timer = setInterval(beat, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
