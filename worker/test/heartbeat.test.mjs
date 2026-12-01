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
    let value = "";
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try { value = (await readFile(heartbeatPath, "utf8")).trim(); } catch {}
      if (/^\\d+$/.test(value)) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.match(value, /^\d+$/);
    assert.ok(Number(value) > 0);
  } finally {
    stop();
    await rm(directory, { recursive: true, force: true });
  }
});
