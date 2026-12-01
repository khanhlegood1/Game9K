import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { startWorkerHeartbeat } from "../src/heartbeat.mjs";

test("writes and refreshes the worker heartbeat", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "game9k-heartbeat-test-"));
  const heartbeatPath = path.join(directory, "heartbeat");
  const stop = startWorkerHeartbeat(heartbeatPath, 10);

  try {
    await new Promise((resolve) => setTimeout(resolve, 35));
    const value = (await readFile(heartbeatPath, "utf8")).trim();
    assert.match(value, /^\d+$/);
    assert.ok(Number(value) > 0);
  } finally {
    stop();
    await rm(directory, { recursive: true, force: true });
  }
});
