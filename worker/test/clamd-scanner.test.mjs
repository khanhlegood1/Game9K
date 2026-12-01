import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClamdScanner } from "../src/clamd-scanner.mjs";

async function withClamd(t, verdict, run) {
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let commandRead = false;
    let responded = false;
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!commandRead) {
        const commandEnd = buffer.indexOf(0);
        if (commandEnd < 0) return;
        assert.equal(buffer.subarray(0, commandEnd).toString("ascii"), "zINSTREAM");
        buffer = buffer.subarray(commandEnd + 1);
        commandRead = true;
      }
      while (buffer.length >= 4) {
        const size = buffer.readUInt32BE(0);
        if (buffer.length < size + 4) return;
        buffer = buffer.subarray(size + 4);
        if (size === 0 && !responded) {
          responded = true;
          socket.end(Buffer.from(verdict + "\\0", "utf8"));
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return run(server.address().port);
}

async function withBuild(t) {
  const root = await mkdtemp(path.join(tmpdir(), "game9k-clamd-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, "index.html"), "<html>safe</html>");
  return { tempRoot: root, manifest: [{ path: "index.html", size: 17 }] };
}

test("streams files using ClamAV INSTREAM and returns a clean verdict", async (t) => {
  const build = await withBuild(t);
  await withClamd(t, "stream: OK", async (port) => {
    const scan = createClamdScanner({ host: "127.0.0.1", port, timeoutMs: 3000 });
    assert.deepEqual(await scan(build), { status: "clean", scannedFiles: 1 });
  });
});

test("returns an infected signature without scanning further files", async (t) => {
  const build = await withBuild(t);
  await withClamd(t, "stream: Eicar-Test-Signature FOUND", async (port) => {
    const scan = createClamdScanner({ host: "127.0.0.1", port, timeoutMs: 3000 });
    const result = await scan(build);
    assert.equal(result.status, "infected");
    assert.equal(result.signature, "stream: Eicar-Test-Signature");
    assert.equal(result.scannedFiles, 1);
  });
});

test("rejects invalid manifest paths before opening a scanner connection", async () => {
  const scan = createClamdScanner({ host: "127.0.0.1", port: 1, timeoutMs: 1000 });
  await assert.rejects(
    scan({ tempRoot: "/tmp", manifest: [{ path: "../escape" }] }),
    /malware_scan_invalid_manifest_path/
  );
});

test("validates scanner timeout and port configuration", () => {
  assert.throws(() => createClamdScanner({ port: 0 }), /invalid_clamd_configuration/);
  assert.throws(() => createClamdScanner({ timeoutMs: 10 }), /invalid_clamd_configuration/);
});
