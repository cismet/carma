import { inflateSync } from "node:zlib";

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/**
 * Whether a png is one single color all over, which is what a map service
 * answers where it has nothing to draw. `undefined` for anything it cannot
 * read (other formats, interlaced images).
 */
export const isBlankPng = (bytes: Uint8Array): boolean | undefined => {
  const data = Buffer.from(bytes);
  if (data.length < 33 || data.readUInt32BE(0) !== 0x89504e47) {
    return undefined;
  }
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  const depth = data[24];
  const channels = CHANNELS[data[25]];
  if (!channels || data[28] !== 0) {
    return undefined;
  }
  const parts: Buffer[] = [];
  for (let at = 8; at + 8 <= data.length; ) {
    const length = data.readUInt32BE(at);
    if (data.toString("latin1", at + 4, at + 8) === "IDAT") {
      parts.push(data.subarray(at + 8, at + 8 + length));
    }
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const pixel = Math.max(1, (depth * channels) / 8);
  const stride = Math.ceil((width * depth * channels) / 8);
  let above = new Uint8Array(stride);
  let first: Uint8Array | undefined;
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    const row = new Uint8Array(raw.subarray(start + 1, start + 1 + stride));
    for (let x = 0; x < stride; x++) {
      const left = x >= pixel ? row[x - pixel] : 0;
      const up = above[x];
      const corner = x >= pixel ? above[x - pixel] : 0;
      row[x] +=
        filter === 1
          ? left
          : filter === 2
          ? up
          : filter === 3
          ? (left + up) >> 1
          : filter === 4
          ? paeth(left, up, corner)
          : 0;
    }
    first ??= row.slice(0, pixel);
    // the last byte of a row may hold padding when pixels are smaller
    const end = depth * channels < 8 ? stride - 1 : stride;
    for (let x = 0; x < end; x++) {
      if (row[x] !== first[x % pixel]) {
        return false;
      }
    }
    above = row;
  }
  return true;
};
