import { describe, expect, it, vi } from "vitest";

type Handler = (event: { target: unknown }) => void;

const setup = async () => {
  vi.resetModules();
  const handlers: Record<string, Handler> = {};
  class FakeCanvas {
    isConnected = true;
  }
  vi.stubGlobal("HTMLCanvasElement", FakeCanvas);
  vi.stubGlobal("window", {
    addEventListener: (type: string, handler: Handler) => {
      handlers[type] = handler;
    },
  });
  const module = await import("./lost-graphics");
  module.watchLostGraphics();
  return { ...module, handlers, FakeCanvas };
};

describe("lost graphics", () => {
  it("counts a canvas on the page whose context was lost", async () => {
    const { handlers, FakeCanvas, isLostGraphicsError } = await setup();
    handlers["webglcontextlost"]({ target: new FakeCanvas() });

    expect(isLostGraphicsError(new Error("anything"))).toBe(true);
  });

  it("forgets a canvas once its context is restored", async () => {
    const { handlers, FakeCanvas, hasLostGraphics } = await setup();
    const canvas = new FakeCanvas();
    handlers["webglcontextlost"]({ target: canvas });
    handlers["webglcontextrestored"]({ target: canvas });

    expect(hasLostGraphics()).toBe(false);
  });

  it("ignores a canvas that left the page, as a removed map does", async () => {
    const { handlers, FakeCanvas, hasLostGraphics } = await setup();
    const canvas = new FakeCanvas();
    handlers["webglcontextlost"]({ target: canvas });
    canvas.isConnected = false;

    expect(hasLostGraphics()).toBe(false);
  });

  it("recognises the renderer error on a lost context by its message", async () => {
    const { isLostGraphicsError } = await setup();

    expect(
      isLostGraphicsError(
        new TypeError(
          "null is not an object (evaluating 'Ki.getContextAttributes().alpha')"
        )
      )
    ).toBe(true);
    expect(isLostGraphicsError(new Error("something else"))).toBe(false);
  });
});
