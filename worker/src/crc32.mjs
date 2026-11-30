const table = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  }
  table[n] = value >>> 0;
}

export function createCrc32() {
  let value = 0xffffffff;
  return {
    update(chunk) {
      for (let index = 0; index < chunk.length; index += 1) {
        value = table[(value ^ chunk[index]) & 0xff] ^ (value >>> 8);
      }
    },
    digest() {
      return (value ^ 0xffffffff) >>> 0;
    }
  };
}
