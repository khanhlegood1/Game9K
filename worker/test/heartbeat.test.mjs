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
      if (/^\d+$/.test(value)) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.match(value, /^\d+$/);
    assert.ok(Number(value) > 0);
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});


test("reports remote heartbeat without overlapping slow callbacks", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "game9k-heartbeat-remote-test-"));
  const heartbeatPath = path.join(directory, "heartbeat");
  let calls = 0;
  let release;
  const blocked = new Promise((resolve) => { release = resolve; });
  const stop = startWorkerHeartbeat(heartbeatPath, 5, async () => {
    calls += 1;
    if (calls === 1) await blocked;
  });

  try {
    await new Promise((resolve) => setTimeout(resolve, 35));
    assert.equal(calls, 1, "slow remote callbacks are not overlapped");
    release();
    for (let attempt = 0; attempt < 20 && calls < 2; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.ok(calls >= 2, "remote heartbeat resumes after the previous callback completes");
  } finally {
    release();
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});

test("remote heartbeat failures do not interrupt local liveness", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "game9k-heartbeat-failure-test-"));
  const heartbeatPath = path.join(directory, "heartbeat");
  const stop = startWorkerHeartbeat(heartbeatPath, 10, async () => {
    throw new Error("telemetry temporarily unavailable");
  });

  try {
    let value = "";
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try { value = (await readFile(heartbeatPath, "utf8")).trim(); } catch {}
      if (/^\d+$/.test(value)) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.match(value, /^\d+$/);
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});
