/**
 * Cesium quantized-mesh-1.0 tiles, read far enough to draw them: the vertex
 * grid and the triangles. Edge lists and extensions (normals, water mask,
 * metadata) are skipped.
 *
 * The Hochwassergefahrenkarte publishes each model run as such a terrain: wet
 * places carry the absolute water surface, dry places are height 0. That is
 * the format the Cesium version of the flooding map drew as its globe, and
 * what the flood layer turns into a water surface in its model mode.
 *
 * Format: https://github.com/CesiumGS/quantized-mesh
 */

/** header: centre (3 doubles), min/max height (2 floats), bounding sphere (4 doubles), horizon occlusion point (3 doubles) */
const HEADER_BYTES = 88;
const MIN_HEIGHT_OFFSET = 24;
const MAX_HEIGHT_OFFSET = 28;
/** u, v and height are quantised to 0..32767 across the tile and the height range */
const QUANTIZED_MAX = 32767;

export type QuantizedMeshTile = {
  /** 0..1 west to east across the tile */
  u: Float32Array;
  /** 0..1 south to north across the tile */
  v: Float32Array;
  /** metres */
  height: Float32Array;
  /** three per triangle, counter-clockwise seen from above */
  indices: Uint32Array;
};

const zigZagDeltaDecode = (encoded: Uint16Array): Int32Array => {
  const decoded = new Int32Array(encoded.length);
  let value = 0;
  for (let i = 0; i < encoded.length; i += 1) {
    const raw = encoded[i];
    value += (raw >> 1) ^ -(raw & 1);
    decoded[i] = value;
  }
  return decoded;
};

/** reads a little-endian array at an offset that need not be aligned */
const readUint16Array = (
  view: DataView,
  offset: number,
  count: number
): Uint16Array => {
  const out = new Uint16Array(count);
  for (let i = 0; i < count; i += 1) {
    out[i] = view.getUint16(offset + i * 2, true);
  }
  return out;
};

const readIndices = (
  view: DataView,
  offset: number,
  count: number,
  wide: boolean
): Uint32Array => {
  const out = new Uint32Array(count);
  // high-water-mark encoding: each index is the highest seen so far minus the code
  let highest = 0;
  for (let i = 0; i < count; i += 1) {
    const code = wide
      ? view.getUint32(offset + i * 4, true)
      : view.getUint16(offset + i * 2, true);
    out[i] = highest - code;
    if (code === 0) highest += 1;
  }
  return out;
};

/**
 * One tile, already gunzipped (the browser does that when the server sends
 * `Content-Encoding: gzip`; `decodeQuantizedMeshResponse` handles the case
 * where it did not).
 */
export const decodeQuantizedMesh = (buffer: ArrayBuffer): QuantizedMeshTile => {
  const view = new DataView(buffer);
  if (buffer.byteLength < HEADER_BYTES + 4) {
    throw new Error(`[FLOOD] quantized-mesh tile too short: ${buffer.byteLength} bytes`);
  }
  const minHeight = view.getFloat32(MIN_HEIGHT_OFFSET, true);
  const maxHeight = view.getFloat32(MAX_HEIGHT_OFFSET, true);
  const heightSpan = maxHeight - minHeight;

  let offset = HEADER_BYTES;
  const vertexCount = view.getUint32(offset, true);
  offset += 4;

  const us = zigZagDeltaDecode(readUint16Array(view, offset, vertexCount));
  offset += vertexCount * 2;
  const vs = zigZagDeltaDecode(readUint16Array(view, offset, vertexCount));
  offset += vertexCount * 2;
  const hs = zigZagDeltaDecode(readUint16Array(view, offset, vertexCount));
  offset += vertexCount * 2;

  const u = new Float32Array(vertexCount);
  const v = new Float32Array(vertexCount);
  const height = new Float32Array(vertexCount);
  for (let i = 0; i < vertexCount; i += 1) {
    u[i] = us[i] / QUANTIZED_MAX;
    v[i] = vs[i] / QUANTIZED_MAX;
    height[i] = minHeight + (hs[i] / QUANTIZED_MAX) * heightSpan;
  }

  // more than 64 Ki vertices need 32-bit indices, aligned to their own size
  const wide = vertexCount > 65536;
  const alignment = wide ? 4 : 2;
  if (offset % alignment !== 0) offset += alignment - (offset % alignment);
  const triangleCount = view.getUint32(offset, true);
  offset += 4;
  const indices = readIndices(view, offset, triangleCount * 3, wide);

  return { u, v, height, indices };
};

const isGzip = (bytes: Uint8Array): boolean =>
  bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

const gunzip = async (buffer: ArrayBuffer): Promise<ArrayBuffer> => {
  const stream = new Blob([buffer])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
};

/**
 * The body of a tile response. cesium-wupp-terrain.cismet.de stores the tiles
 * gzipped and sends `Content-Encoding: gzip`, so the browser normally hands
 * over plain bytes; a server or cache that drops the header leaves them
 * compressed, which is caught here.
 */
export const decodeQuantizedMeshResponse = async (
  buffer: ArrayBuffer
): Promise<QuantizedMeshTile> => {
  const bytes = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  return decodeQuantizedMesh(isGzip(bytes) ? await gunzip(buffer) : buffer);
};
