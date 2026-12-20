import { REVISION } from "three";
import { describe, expect, it } from "vitest";

import {
  DRACO_DECODER_PATH,
  KTX2_TRANSCODER_PATH,
  THREE_WASM_REVISION,
} from "./three-wasm-decoders";

describe("three wasm decoder paths", () => {
  it("point at the decoder folder of the installed three release", () => {
    // A failure here means three was upgraded: upload its
    // examples/jsm/libs/{draco,basis} as wasm/three-r<REVISION>/ to the asset
    // host, then raise THREE_WASM_REVISION.
    expect(THREE_WASM_REVISION).toBe(REVISION);
  });

  it("serve both decoders from the own asset host", () => {
    expect(DRACO_DECODER_PATH).toBe(
      `https://assets.cismet.de/wasm/three-r${REVISION}/draco/`
    );
    expect(KTX2_TRANSCODER_PATH).toBe(
      `https://assets.cismet.de/wasm/three-r${REVISION}/basis/`
    );
  });
});
