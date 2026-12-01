import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.mjs";
import { createPreviewHost } from "../src/security.mjs";

const gameId = "123e4567-e89b-42d3-a456-426614174000";
const versionId = "123e4567-e89b-42d3-a456-426614174001";
const secret = "0123456789abcdef0123456789abcdef";
const baseDomain = "preview.game9k.net";
const appBaseDomain = "game9k.com";
const objectKey = "games/" + gameId + "/versions/" + versionId + "/assets/video.mp4";

async function requestWithR2(t, requestHeaders, r2) {
  const expiresAt = Math.floor(Date.now() / 1000) + 600;
  const url = new URL(await createPreviewHost({
    gameId, versionId, expiresAt, baseDomain, appBaseDomain, secret, scope: "player"
  }));
  url.pathname = "/assets/video.mp4";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const target = new URL(String(input));
    if (target.pathname === "/rest/v1/game_versions") {
      return Response.json([{
        status: "published",
        inspected_object_key: "games/" + gameId + "/versions/" + versionId + "/"
      }]);
    }
    if (target.pathname === "/rest/v1/games") return Response.json([{ id: gameId }]);
    throw new Error("unexpected database request " + target.pathname);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const request = new Request(url, { headers: requestHeaders });
  return worker.fetch(request, {
    PREVIEW_BASE_DOMAIN: baseDomain,
    APP_BASE_DOMAIN: appBaseDomain,
    PREVIEW_SIGNING_SECRET: secret,
    PREVIEW_PARENT_ORIGINS: "https://game9k.com",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
    INSPECTED_BUILDS: r2
  });
}

function metadata(overrides = {}) {
  return {
    size: 100,
    httpEtag: '"range-etag"',
    writeHttpMetadata(headers) { headers.set("Content-Type", "video/mp4"); },
    ...overrides
  };
}

test("GET serves a single R2 byte range as 206 with Content-Range", async (t) => {
  let receivedRange;
  const response = await requestWithR2(t, { Range: "bytes=10-19" }, {
    async get(key, options) {
      assert.equal(key, objectKey);
      receivedRange = options.range.get("range");
      return {
        ...metadata({ range: { offset: 10, length: 10 } }),
        body: new Blob(["0123456789"]).stream()
      };
    },
    async head() { throw new Error("HEAD should not be called"); }
  });
  assert.equal(receivedRange, "bytes=10-19");
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(response.headers.get("content-range"), "bytes 10-19/100");
  assert.equal(response.headers.get("content-length"), "10");
  assert.equal(await response.text(), "0123456789");
});

test("GET returns 416 and the object size for an unsatisfiable byte range", async (t) => {
  let headCalls = 0;
  const response = await requestWithR2(t, { Range: "bytes=1000-1100" }, {
    async get() { throw new Error("Invalid range (10039)"); },
    async head(key) {
      headCalls += 1;
      assert.equal(key, objectKey);
      return metadata();
    }
  });
  assert.equal(response.status, 416);
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(response.headers.get("content-range"), "bytes */100");
  assert.equal(headCalls, 1);
});

test("GET ignores Range when If-Range does not match the current ETag", async (t) => {
  let options;
  let headCalls = 0;
  const response = await requestWithR2(t, {
    Range: "bytes=0-9",
    "If-Range": '"stale-etag"'
  }, {
    async get(_key, receivedOptions) {
      options = receivedOptions;
      return {
        ...metadata(),
        body: new Blob(["full object"]).stream()
      };
    },
    async head() {
      headCalls += 1;
      return metadata();
    }
  });
  assert.equal(headCalls, 1);
  assert.equal(options, undefined);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-range"), null);
  assert.equal(await response.text(), "full object");
});

test("GET honors Range when If-Range exactly matches the current strong ETag", async (t) => {
  let receivedRange;
  let headCalls = 0;
  const response = await requestWithR2(t, {
    Range: "bytes=10-19",
    "If-Range": '"range-etag"'
  }, {
    async head() {
      headCalls += 1;
      return metadata();
    },
    async get(_key, options) {
      receivedRange = options.range.get("range");
      return {
        ...metadata({ range: { offset: 10, length: 10 } }),
        body: new Blob(["0123456789"]).stream()
      };
    }
  });
  assert.equal(headCalls, 1);
  assert.equal(receivedRange, "bytes=10-19");
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 10-19/100");
  assert.equal(response.headers.get("content-length"), "10");
  assert.equal(await response.text(), "0123456789");
});

test("GET ignores a weak If-Range validator even when R2 reports the same weak ETag", async (t) => {
  let options;
  let headCalls = 0;
  const response = await requestWithR2(t, {
    Range: "bytes=0-9",
    "If-Range": 'W/"range-etag"'
  }, {
    async head() {
      headCalls += 1;
      return metadata({ httpEtag: 'W/"range-etag"' });
    },
    async get(_key, receivedOptions) {
      options = receivedOptions;
      return {
        ...metadata({ httpEtag: 'W/"range-etag"' }),
        body: new Blob(["full object"]).stream()
      };
    }
  });
  assert.equal(headCalls, 1);
  assert.equal(options, undefined);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-range"), null);
  assert.equal(await response.text(), "full object");
});

test("GET preserves 206 when an explicit range covers the entire object", async (t) => {
  const response = await requestWithR2(t, { Range: "bytes=0-99" }, {
    async get(_key, options) {
      assert.equal(options.range.get("range"), "bytes=0-99");
      return {
        ...metadata({ range: { offset: 0, length: 100 } }),
        body: new Blob(["x".repeat(100)]).stream()
      };
    },
    async head() { throw new Error("HEAD should not be called"); }
  });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 0-99/100");
  assert.equal(response.headers.get("content-length"), "100");
  assert.equal((await response.text()).length, 100);
});

test("GET fails closed when R2 returns malformed range metadata", async (t) => {
  const response = await requestWithR2(t, { Range: "bytes=0-9" }, {
    async get() {
      return {
        ...metadata({ range: { offset: -1, length: 10 } }),
        body: new Blob(["partial body must not be served as a full file"]).stream()
      };
    },
    async head() { throw new Error("HEAD should not be called"); }
  });
  assert.equal(response.status, 502);
  assert.equal(response.headers.get("content-range"), null);
  assert.equal(await response.text(), "Preview storage returned invalid range metadata");
});

test("GET fails closed when R2 range metadata exceeds the object size", async (t) => {
  const response = await requestWithR2(t, { Range: "bytes=90-110" }, {
    async get() {
      return {
        ...metadata({ range: { offset: 90, length: 21 } }),
        body: new Blob(["partial"]).stream()
      };
    },
    async head() { throw new Error("HEAD should not be called"); }
  });
  assert.equal(response.status, 502);
  assert.equal(response.headers.get("content-range"), null);
  assert.equal(await response.text(), "Preview storage returned invalid range metadata");
});


test("GET fails closed when R2 returns an invalid full-object size", async (t) => {
  for (const size of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const response = await requestWithR2(t, {}, {
      async get() {
        return {
          ...metadata({ size }),
          body: new Blob(["must not be served"]).stream()
        };
      }
    });
    assert.equal(response.status, 502);
    assert.equal(await response.text(), "Preview storage returned invalid object metadata");
    assert.equal(response.headers.get("content-length"), null);
  }
});

test("GET fails closed when an unsatisfiable-range lookup returns an invalid object size", async (t) => {
  const response = await requestWithR2(t, { Range: "bytes=1000-1100" }, {
    async get() { throw new Error("Invalid range (10039)"); },
    async head() { return metadata({ size: -1 }); }
  });
  assert.equal(response.status, 502);
  assert.equal(response.headers.get("content-range"), null);
  assert.equal(await response.text(), "Preview storage returned invalid object metadata");
});
