/**
 * Where three's tile decoders load their WebAssembly from at runtime.
 *
 * DRACOLoader and KTX2Loader fetch a JS wrapper and a .wasm file from a folder
 * the host names. They come from our own asset host instead of a public CDN
 * (gstatic for Draco, jsDelivr for the Basis transcoder), one folder per three
 * release: a copy of `node_modules/three/examples/jsm/libs/{draco,basis}` of
 * that release, uploaded to `1010-updates.cismet.de/docs/wasm/` on boxy (ssh
 * host `dboxy`). The Basis transcoder has to match three's KTX2Loader, so a
 * three upgrade needs the new folder uploaded and this revision changed;
 * `three-wasm-decoders.spec.ts` fails until both happened.
 */
export const THREE_WASM_REVISION = "186";

const THREE_WASM_BASE = `https://assets.cismet.de/wasm/three-r${THREE_WASM_REVISION}/`;

/** Draco decoder for compressed glTF geometry. */
export const DRACO_DECODER_PATH = `${THREE_WASM_BASE}draco/`;

/** Basis Universal transcoder for KTX2 textures (glTF `KHR_texture_basisu`). */
export const KTX2_TRANSCODER_PATH = `${THREE_WASM_BASE}basis/`;
