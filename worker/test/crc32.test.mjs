import test from "node:test";
import assert from "node:assert/strict";
import { createCrc32 } from "../src/crc32.mjs";

test("computes the standard CRC32 check vector", () => {
  const crc = createCrc32();
  crc.update(Buffer.from("1234"));
  crc.update(Buffer.from("56789"));
  assert.equal(crc.digest(), 0xcbf43926);
});
