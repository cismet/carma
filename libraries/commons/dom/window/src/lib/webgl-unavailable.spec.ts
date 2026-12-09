import { describe, expect, it } from "vitest";

import { isWebGLUnavailableError } from "./webgl-unavailable";

describe("isWebGLUnavailableError", () => {
  it("recognises MapLibre's message when no creation event came", () => {
    expect(isWebGLUnavailableError(new Error("Failed to initialize WebGL"))).toBe(
      true
    );
  });

  it("recognises MapLibre's JSON string of the creation event", () => {
    const message = JSON.stringify({
      requestedAttributes: { alpha: true, depth: true, stencil: true },
      statusMessage: "",
      type: "webglcontextcreationerror",
      message: "Failed to initialize WebGL",
    });

    expect(isWebGLUnavailableError(new Error(message))).toBe(true);
  });

  it("leaves other errors alone", () => {
    expect(isWebGLUnavailableError(new Error("something else"))).toBe(false);
    expect(
      isWebGLUnavailableError(
        new TypeError(
          "null is not an object (evaluating 'Ki.getContextAttributes().alpha')"
        )
      )
    ).toBe(false);
  });
});
