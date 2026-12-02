import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createClamdScanner } from "../src/clamd-scanner.mjs";

const host = process.env.CLAMD_HOST || "127.0.0.1";
const port = Number(process.env.CLAMD_PORT || 3310);
const timeoutMs = Number(process.env.CLAMD_TIMEOUT_MS || 10_000);
const readinessTimeoutMs = Number(process.env.CLAMD_READINESS_TIMEOUT_MS || 8 * 60_000);
const cleanContent = "Game9K ClamAV integration clean fixture.";
const eicar = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
const root = await mkdtemp(path.join(tmpdir(), "game9k-clamd-integration-"));

try {
  await writeFile(path.join(root, "clean.txt"), cleanContent);
  await writeFile(path.join(root, "eicar.txt"), eicar);

  const scan = createClamdScanner({ host, port, timeoutMs });
  const cleanManifest = [{ path: "clean.txt", size: Buffer.byteLength(cleanContent) }];
  const deadline = Date.now() + readinessTimeoutMs;
  let cleanResult;
  let lastError;

  while (Date.now() < deadline) {
    try {
      cleanResult = await scan({ tempRoot: root, manifest: cleanManifest });
      break;
    } catch (error) {
      lastError = error;
      await delay(5_000);
    }
  }

  if (!cleanResult) {
    throw new Error("clamd_not_ready_before_deadline: " + (lastError?.message || "no response"));
  }
  assert.equal(cleanResult.status, "clean", "known-clean fixture must receive a clean verdict");
  assert.equal(cleanResult.scannedFiles, 1);

  const infectedResult = await scan({
    tempRoot: root,
    manifest: [{ path: "eicar.txt", size: Buffer.byteLength(eicar) }]
  });
  assert.equal(infectedResult.status, "infected", "ClamAV must detect the EICAR test signature");
  assert.match(infectedResult.signature, /Eicar-Test-Signature/i);

  const unavailableScanner = createClamdScanner({ host: "127.0.0.1", port: 1, timeoutMs: 1_000 });
  await assert.rejects(
    unavailableScanner({ tempRoot: root, manifest: cleanManifest }),
    (error) => {
      assert.ok(["ECONNREFUSED", "ETIMEDOUT"].includes(error.code));
      return true;
    },
    "an unavailable scanner must fail closed"
  );

  console.log("ClamAV integration passed: daemon ready, clean fixture accepted, EICAR detected, unavailable scanner rejected.");
} finally {
  await rm(root, { recursive: true, force: true });
}
