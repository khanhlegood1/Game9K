import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  downloadQuarantineObject,
  uploadInspectedFiles
} from "../src/archive-inspector.mjs";

async function temporaryDirectory(t) {
  const directory = await mkdtemp(path.join(tmpdir(), "game9k-r2-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function fakeGetObject(body, contentLength) {
  const calls = [];
  return {
    calls,
    async send(command) {
      calls.push(command);
      assert.equal(command.constructor.name, "GetObjectCommand");
      return { Body: body, ContentLength: contentLength };
    }
  };
}

test("downloads a quarantine object and returns its SHA-256", async (t) => {
  const directory = await temporaryDirectory(t);
  const destination = path.join(directory, "build.zip");
  const payload = Buffer.from("zip-payload");
  const client = fakeGetObject(Readable.from([payload]), payload.length);
  const result = await downloadQuarantineObject(client, "quarantine", "uploads/a.zip", payload.length, destination, 1024);
  assert.equal(result.bytes, payload.length);
  assert.equal(result.sha256, createHash("sha256").update(payload).digest("hex"));
  assert.deepEqual(await readFile(destination), payload);
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].input.Bucket, "quarantine");
  assert.equal(client.calls[0].input.Key, "uploads/a.zip");
});

test("rejects a missing quarantine object body", async (t) => {
  const directory = await temporaryDirectory(t);
  const destination = path.join(directory, "missing.zip");
  const client = fakeGetObject(undefined, 4);
  await assert.rejects(
    downloadQuarantineObject(client, "q", "missing.zip", 4, destination, 100),
    /quarantine_object_body_missing/
  );
});

test("rejects Content-Length mismatch before writing", async (t) => {
  const directory = await temporaryDirectory(t);
  const destination = path.join(directory, "mismatch.zip");
  const client = fakeGetObject(Readable.from([Buffer.from("abc")]), 3);
  await assert.rejects(
    downloadQuarantineObject(client, "q", "mismatch.zip", 4, destination, 100),
    /quarantine_object_size_mismatch/
  );
  await assert.rejects(readFile(destination), { code: "ENOENT" });
});

test("removes a partial archive when the streamed download exceeds limits", async (t) => {
  const directory = await temporaryDirectory(t);
  const destination = path.join(directory, "oversized.zip");
  const client = fakeGetObject(Readable.from([Buffer.from("1234"), Buffer.from("5678")]), 8);
  await assert.rejects(
    downloadQuarantineObject(client, "q", "oversized.zip", 8, destination, 5),
    /archive_download_size_limit_exceeded/
  );
  await assert.rejects(readFile(destination), { code: "ENOENT" });
});

test("removes a partial archive when the stream ends before the declared size", async (t) => {
  const directory = await temporaryDirectory(t);
  const destination = path.join(directory, "truncated.zip");
  const client = fakeGetObject(Readable.from([Buffer.from("short")]), 8);
  await assert.rejects(
    downloadQuarantineObject(client, "q", "truncated.zip", 8, destination, 100),
    /archive_download_size_mismatch/
  );
  await assert.rejects(readFile(destination), { code: "ENOENT" });
});

test("uploads each inspected file with immutable key, content type and SHA-256 metadata", async (t) => {
  const directory = await temporaryDirectory(t);
  await writeFile(path.join(directory, "index.html"), "<html>ok</html>");
  await writeFile(path.join(directory, "assets.js"), "console.log('ok')");
  const manifest = [
    { path: "index.html", size: 15, sha256: sha256("<html>ok</html>"), content_type: "text/html; charset=utf-8" },
    { path: "assets.js", size: 17, sha256: sha256("console.log('ok')"), content_type: "text/javascript; charset=utf-8" }
  ];
  const calls = [];
  const client = {
    async send(command) {
      assert.equal(command.constructor.name, "PutObjectCommand");
      const body = Buffer.isBuffer(command.input.Body)
        ? command.input.Body.toString("utf8")
        : await (async () => {
            const chunks = [];
            for await (const chunk of command.input.Body) chunks.push(chunk);
            return Buffer.concat(chunks).toString("utf8");
          })();
      calls.push({ input: command.input, body });
      return {};
    }
  };
  await uploadInspectedFiles(client, "inspected", "games/g1/versions/v1/", directory, manifest);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].input.Key, "games/g1/versions/v1/index.html");
  assert.equal(calls[0].input.ContentType, "text/html; charset=utf-8");
  assert.equal(calls[0].input.Metadata.sha256, sha256("<html>ok</html>"));
  assert.equal(calls[0].input.ContentLength, 15);
  assert.equal(calls[0].body, "<html>ok</html>");
  assert.equal(calls[1].input.Key, "games/g1/versions/v1/assets.js");
  assert.equal(calls[1].body, "console.log('ok')");
});

test("stops uploading after the first object-store failure", async (t) => {
  const directory = await temporaryDirectory(t);
  await writeFile(path.join(directory, "one.js"), "one");
  await writeFile(path.join(directory, "two.js"), "two");
  const calls = [];
  const client = {
    async send(command) {
      calls.push(command.input.Key);
      throw new Error("r2_put_failed");
    }
  };
  await assert.rejects(
    uploadInspectedFiles(client, "inspected", "versions/v1/", directory, [
      { path: "one.js", size: 3, sha256: sha256("one"), content_type: "text/javascript; charset=utf-8" },
      { path: "two.js", size: 3, sha256: sha256("two"), content_type: "text/javascript; charset=utf-8" }
    ]),
    /r2_put_failed/
  );
  assert.deepEqual(calls, ["versions/v1/one.js"]);
});

test("refuses to upload a file that changed size after manifest creation", async (t) => {
  const directory = await temporaryDirectory(t);
  await writeFile(path.join(directory, "game.js"), "changed");
  let sendCalls = 0;
  const client = { async send() { sendCalls += 1; } };
  await assert.rejects(
    uploadInspectedFiles(client, "inspected", "versions/v1/", directory, [
      { path: "game.js", size: 4, sha256: "c".repeat(64), content_type: "text/javascript; charset=utf-8" }
    ]),
    /extracted_file_changed/
  );
  assert.equal(sendCalls, 0);
});

test("rejects same-size content tampering before sending bytes to R2", async (t) => {
  const directory = await temporaryDirectory(t);
  await writeFile(path.join(directory, "game.js"), "evil!!");
  let sendCalls = 0;
  const client = { async send() { sendCalls += 1; } };
  await assert.rejects(
    uploadInspectedFiles(client, "inspected", "versions/v1/", directory, [
      { path: "game.js", size: 6, sha256: sha256("valid!"), content_type: "text/javascript; charset=utf-8" }
    ]),
    /extracted_file_integrity_mismatch/
  );
  assert.equal(sendCalls, 0);
});

test("deletes successfully uploaded objects when a later R2 put fails", async (t) => {
  const directory = await temporaryDirectory(t);
  await writeFile(path.join(directory, "one.js"), "one");
  await writeFile(path.join(directory, "two.js"), "two");
  const calls = [];
  const client = {
    async send(command) {
      const name = command.constructor.name;
      calls.push({ name, input: command.input });
      if (name === "PutObjectCommand" && command.input.Key.endsWith("two.js")) {
        throw new Error("r2_put_failed");
      }
      if (name === "DeleteObjectsCommand") return { Deleted: command.input.Delete.Objects };
      return {};
    }
  };
  await assert.rejects(
    uploadInspectedFiles(client, "inspected", "versions/v1/", directory, [
      { path: "one.js", size: 3, sha256: sha256("one"), content_type: "text/javascript; charset=utf-8" },
      { path: "two.js", size: 3, sha256: sha256("two"), content_type: "text/javascript; charset=utf-8" }
    ]),
    /r2_put_failed/
  );
  assert.deepEqual(calls.map((call) => call.name), [
    "PutObjectCommand", "PutObjectCommand", "DeleteObjectsCommand"
  ]);
  assert.deepEqual(calls[2].input.Delete.Objects, [{ Key: "versions/v1/one.js" }]);
});

test("preserves the upload error when R2 cleanup also fails", async (t) => {
  const directory = await temporaryDirectory(t);
  await writeFile(path.join(directory, "one.js"), "one");
  await writeFile(path.join(directory, "two.js"), "two");
  const client = {
    async send(command) {
      if (command.constructor.name === "PutObjectCommand" && command.input.Key.endsWith("two.js")) {
        throw new Error("primary_upload_failure");
      }
      if (command.constructor.name === "DeleteObjectsCommand") throw new Error("cleanup_failed");
      return {};
    }
  };
  let caught;
  try {
    await uploadInspectedFiles(client, "inspected", "versions/v1/", directory, [
      { path: "one.js", size: 3, sha256: sha256("one"), content_type: "text/javascript; charset=utf-8" },
      { path: "two.js", size: 3, sha256: sha256("two"), content_type: "text/javascript; charset=utf-8" }
    ]);
  } catch (error) { caught = error; }
  assert.match(caught.message, /primary_upload_failure/);
  assert.equal(caught.cleanupErrors.length, 1);
  assert.match(caught.cleanupErrors[0].message, /cleanup_failed/);
});


test("cleans promoted R2 objects if the worker lease is lost during promotion", async (t) => {
  const tempRoot = await temporaryDirectory(t);
  const body = Buffer.from("<html>ok</html>");
  await writeFile(path.join(tempRoot, "index.html"), body);
  const manifest = [{
    path: "index.html",
    size: body.length,
    sha256: sha256(body),
    content_type: "text/html"
  }];
  const calls = [];
  const s3 = {
    async send(command) {
      if (command.constructor.name === "PutObjectCommand") calls.push(["put", command.input.Key]);
      if (command.constructor.name === "DeleteObjectsCommand") {
        calls.push(["delete", command.input.Delete.Objects]);
      }
      return {};
    }
  };
  let checks = 0;
  await assert.rejects(
    uploadInspectedFiles(s3, "inspected", "games/g/v/", tempRoot, manifest, () => {
      checks += 1;
      if (checks === 2) throw new Error("version_scan_lease_lost");
    }),
    /version_scan_lease_lost/
  );
  assert.deepEqual(calls, [
    ["put", "games/g/v/index.html"],
    ["delete", [{ Key: "games/g/v/index.html" }]]
  ]);
});
