// @vitest-environment jsdom
import type maplibregl from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const difference = vi.hoisted(() => ({ value: 1 }));
const steady = vi.hoisted(() => ({ value: false }));

vi.mock("maplibre-gl", () => ({ default: {} }));
vi.mock("./frame-compare", () => ({
  sampleFrame: () => new Uint8ClampedArray(4),
  frameDifference: () => difference.value,
  createSteadyCheck: () => ({
    reset: () => undefined,
    isSteady: () => steady.value,
  }),
}));

import { coverWithPicture, handOverBootMap, isBootMapActive } from ".";

const createMap = () => {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const canvas = document.createElement("canvas");
  const state = { x: 0, bearing: 0, loaded: false };
  const map = {
    on: (type: string, listener: (event: unknown) => void) => {
      const known = listeners.get(type) ?? new Set();
      listeners.set(type, known.add(listener));
    },
    off: (type: string, listener: (event: unknown) => void) =>
      listeners.get(type)?.delete(listener),
    getCanvas: () => canvas,
    getCenter: () => state.x,
    project: (x: number) => ({
      x,
      dist: (b: { x: number }) => Math.abs(b.x - x),
    }),
    getBearing: () => state.bearing,
    getPitch: () => 0,
    loaded: () => state.loaded,
  };
  const fire = (type: string, event: unknown = {}) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
  };
  return { map: map as unknown as maplibregl.Map, canvas, state, fire };
};

const start = () => {
  const picture = document.createElement("div");
  picture.append(document.createElement("canvas"));
  document.body.append(picture);
  coverWithPicture(picture);
  const app = createMap();
  handOverBootMap(app.map);
  return { picture, ...app };
};

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
      "setTimeout",
      "clearTimeout",
    ],
  });
  vi.advanceTimersByTime(1000);
  difference.value = 1;
  steady.value = false;
});

afterEach(() => {
  // the longest a picture stays, so that no test leaves one behind
  vi.advanceTimersByTime(20_000);
  vi.useRealTimers();
});

describe("handing the picture over to the app map", () => {
  it("hides the app map while it looks different", () => {
    const { canvas, picture, fire } = start();
    fire("render");
    expect(canvas.style.opacity).toBe("0");
    expect(picture.isConnected).toBe(true);
  });

  it("takes over once both look the same", () => {
    const { canvas, picture, fire } = start();
    difference.value = 0.005;
    fire("render");
    expect(isBootMapActive()).toBe(false);
    vi.advanceTimersByTime(300);
    expect(canvas.style.opacity).toBe("");
    expect(picture.isConnected).toBe(false);
  });

  it("takes over with other content once the map is complete", () => {
    const { state, fire } = start();
    fire("render");
    vi.advanceTimersByTime(1600);
    expect(isBootMapActive()).toBe(true);
    // loaded without drawing anything new
    state.loaded = true;
    vi.advanceTimersByTime(1600);
    expect(isBootMapActive()).toBe(false);
  });

  it("takes over from a complete map that never stops drawing", () => {
    const { state, fire } = start();
    const draw = () => {
      vi.advanceTimersByTime(200);
      fire("render");
    };
    steady.value = true;
    draw();
    expect(isBootMapActive()).toBe(true);
    state.loaded = true;
    draw();
    expect(isBootMapActive()).toBe(false);
  });

  it("takes over at once when the user moves the map", () => {
    const { fire } = start();
    fire("move", { originalEvent: {} });
    expect(isBootMapActive()).toBe(false);
  });

  it("ignores a camera correction too small to see, not a real change", () => {
    const { state, fire } = start();
    state.x = 1;
    fire("move");
    expect(isBootMapActive()).toBe(true);
    state.bearing = 5;
    fire("move");
    expect(isBootMapActive()).toBe(false);
  });

  it("never keeps the picture longer than 15 seconds", () => {
    const { picture } = start();
    vi.advanceTimersByTime(15_300);
    expect(isBootMapActive()).toBe(false);
    expect(picture.isConnected).toBe(false);
  });
});
