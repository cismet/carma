import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

import { KTX2_TRANSCODER_PATH } from "./three-wasm-decoders";

/**
 * KTX2 / Basis Universal tile textures (glTF `KHR_texture_basisu`).
 *
 * The engine owns no transcoder. A host registers a loader source (cage's
 * `acquireKtx2TextureLoader`, through the addons bridge) and every tiles
 * runtime leases from it while its renderer exists. Without a registration
 * the runtimes have no KTX2 loader: tiles that require KTX2 fail like any
 * other unreadable payload, and source readers are told to keep to JPEG/PNG.
 */

type GlContext = WebGLRenderingContext | WebGL2RenderingContext;

export type TilesetKtx2Lease = {
  loader: KTX2Loader;
  /** Idempotent; the source decides what the last release frees. */
  release: () => void;
};

/** `transcoderPath` is the folder the Basis transcoder (JS + wasm) loads from. */
export type TilesetKtx2LoaderSource = (
  gl: GlContext | null,
  transcoderPath: string
) => TilesetKtx2Lease | null;

let source: TilesetKtx2LoaderSource | undefined;

/** A second registration replaces the first; runtimes built later use it. */
export const registerTilesetKtx2Loader = (
  next: TilesetKtx2LoaderSource | undefined
): void => {
  source = next;
};

/**
 * `readGl` runs only when a host registered a source, so runtimes on maps
 * without KTX2 support (and test doubles without a canvas) never touch the
 * canvas.
 */
export const acquireTilesetKtx2Loader = (
  readGl: () => GlContext | null
): TilesetKtx2Lease | null => {
  if (!source) return null;
  const gl = readGl();
  return gl ? source(gl, KTX2_TRANSCODER_PATH) : null;
};

/**
 * The context MapLibre draws into, which is also the one the shared three
 * renderer wraps. `getContext` hands back an existing context unchanged and
 * returns null for the other kind, so on a map's canvas this never creates a
 * second context.
 */
export const readCanvasGlContext = (
  canvas: Pick<HTMLCanvasElement, "getContext">
): GlContext | null =>
  canvas.getContext("webgl2") ?? canvas.getContext("webgl");
