import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { KTX2_TRANSCODER_PATH } from "./three-wasm-decoders";

import {
  acquireTilesetKtx2Loader,
  readCanvasGlContext,
  registerTilesetKtx2Loader,
} from "./tileset-ktx2-textures";

const gl = {} as WebGL2RenderingContext;

afterEach(() => registerTilesetKtx2Loader(undefined));

describe("tileset KTX2 loader registry", () => {
  it("has no loader until a host registers one, and never reads the canvas", () => {
    const readGl = vi.fn(() => gl);
    expect(acquireTilesetKtx2Loader(readGl)).toBeNull();
    expect(readGl).not.toHaveBeenCalled();
  });

  it("leases from the registered source with the runtime's context", () => {
    const lease = { loader: {} as KTX2Loader, release: vi.fn() };
    const source = vi.fn(() => lease);
    registerTilesetKtx2Loader(source);
    expect(acquireTilesetKtx2Loader(() => gl)).toBe(lease);
    expect(source).toHaveBeenCalledWith(gl, KTX2_TRANSCODER_PATH);
  });

  it("does not ask the source without a context", () => {
    const source = vi.fn();
    registerTilesetKtx2Loader(source);
    expect(acquireTilesetKtx2Loader(() => null)).toBeNull();
    expect(source).not.toHaveBeenCalled();
  });
});

describe("readCanvasGlContext", () => {
  it("returns the canvas's WebGL 1 context when it has no WebGL 2 one", () => {
    const webgl = {} as WebGLRenderingContext;
    const getContext = vi.fn((kind: string) =>
      kind === "webgl" ? webgl : null
    );
    expect(
      readCanvasGlContext({ getContext } as unknown as HTMLCanvasElement)
    ).toBe(webgl);
    expect(getContext.mock.calls.map(([kind]) => kind)).toEqual([
      "webgl2",
      "webgl",
    ]);
  });
});
