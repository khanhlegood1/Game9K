import net from "node:net";
import path from "node:path";
import { createReadStream } from "node:fs";

function writeChunk(socket, buffer) {
  return new Promise((resolve, reject) => {
    if (!socket.write(buffer)) {
      socket.once("drain", resolve);
      socket.once("error", reject);
    } else resolve();
  });
}

function frame(buffer) {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(buffer.length, 0);
  return Buffer.concat([header, buffer]);
}

async function scanOneFile({ host, port, timeoutMs, filePath }) {
  const socket = net.createConnection({ host, port });
  let response = "";
  let settled = false;
  const result = new Promise((resolve, reject) => {
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      error ? reject(error) : resolve(value);
    };
    socket.setTimeout(timeoutMs, () => {
      const error = new Error("clamd_scan_timeout");
      error.code = "ETIMEDOUT";
      finish(error);
    });
    socket.on("error", (error) => finish(error));
    socket.on("data", (chunk) => {
      response += chunk.toString("utf8");
      if (response.length > 4096) return finish(new Error("clamd_response_too_large"));
      if (response.includes("\\0")) finish(null, response.replace(/\\0/g, "").trim());
    });
    socket.once("connect", async () => {
      try {
        await writeChunk(socket, Buffer.from("zINSTREAM\\0", "ascii"));
        for await (const chunk of createReadStream(filePath, { highWaterMark: 64 * 1024 })) {
          await writeChunk(socket, frame(chunk));
        }
        await writeChunk(socket, Buffer.alloc(4));
      } catch (error) {
        finish(error);
      }
    });
  });
  return result;
}

export function createClamdScanner({ host = "clamav", port = 3310, timeoutMs = 120_000 } = {}) {
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 600_000) {
    throw new Error("invalid_clamd_configuration");
  }

  return async function scanExtractedBuild({ tempRoot, manifest }) {
    if (!tempRoot || !Array.isArray(manifest)) throw new Error("malware_scan_input_required");
    let scannedFiles = 0;
    for (const file of manifest) {
      const relative = String(file.path || "");
      if (!relative || path.isAbsolute(relative) || relative.split(/[\\/]/).some((part) => !part || part === "." || part === "..")) {
        throw new Error("malware_scan_invalid_manifest_path");
      }
      const response = await scanOneFile({
        host,
        port,
        timeoutMs,
        filePath: path.join(tempRoot, ...relative.split("/"))
      });
      scannedFiles += 1;
      if (response.endsWith(" FOUND")) {
        return { status: "infected", signature: response.slice(0, -6).slice(0, 160), scannedFiles };
      }
      if (!response.endsWith(" OK")) {
        throw new Error("clamd_scan_failed:" + response.slice(0, 160));
      }
    }
    return { status: "clean", scannedFiles };
  };
}
