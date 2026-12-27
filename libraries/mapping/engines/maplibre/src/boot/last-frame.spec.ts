// @vitest-environment jsdom
import type maplibregl from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** what the map shows: frames with the same number look the same */
const view = vi.hoisted(() => ({ value: 0 }));

vi.mock("./frame-compare", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./frame-compare")>()),
  sampleFrame: () => new Uint8ClampedArray(4).fill(view.value),
}));

import { pictureUrl } from "./first-paint";
import { keepLastFrame } from "./last-frame";

const cache = new Map<string, unknown>();
const stored = () => [...cache.keys()];

const createMap = () => {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const canvas = document.createElement("canvas");
  const state = { loaded: true, moving: false };
  const on = (type: string, listener: (event: unknown) => void) =>
    listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
  const fire = (type: string, event: unknown = {}) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
  };
  const map = {
    on,
    once: (type: string, listener: (event: unknown) => void) => {
      const wrapped = (event: unknown) => {
        listeners.get(type)?.delete(wrapped);
        listener(event);
      };
      on(type, wrapped);
    },
    getCanvas: () => canvas,
    isMoving: () => state.moving,
    loaded: () => state.loaded,
    triggerRepaint: () => fire("render"),
  };
  return { map: map as unknown as maplibregl.Map, state, fire };
};

/** a map on which something always moves */
const drawFor = async (fire: (type: string) => void, ms: number) => {
  for (let at = 0; at < ms; at += 100) {
    fire("render");
    await vi.advanceTimersByTimeAsync(100);
  }
};

beforeEach(() => {
  cache.clear();
  view.value = 0;
  window.location.hash = "#/?zoom=17";
  vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
  vi.advanceTimersByTime(1000);
  vi.stubGlobal("caches", {
    open: async () => ({
      put: async (url: string, response: unknown) => cache.set(url, response),
      delete: async (url: string) => cache.delete(url),
      keys: async () => stored(),
    }),
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, window.innerWidth, window.innerHeight)
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as null);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    (callback) => callback(new Blob(["picture"]))
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("keepLastFrame", () => {
  it("stores the view once the map has gone quiet", async () => {
    const { map, fire } = createMap();
    keepLastFrame(map, { cacheName: "app.lastFrame" });
    fire("render");
    await vi.advanceTimersByTimeAsync(700);
    expect(stored()).toEqual([pictureUrl()]);
  });

  it("stores a map that never stops drawing once it stands still", async () => {
    const { map, fire } = createMap();
    keepLastFrame(map, { cacheName: "app.lastFrame" });
    await drawFor(fire, 1600);
    expect(stored()).toEqual([pictureUrl()]);
  });

  it("stores nothing of a map that is still loading", async () => {
    const { map, state, fire } = createMap();
    state.loaded = false;
    keepLastFrame(map, { cacheName: "app.lastFrame" });
    await drawFor(fire, 8000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(stored()).toEqual([]);
    state.loaded = true;
    await drawFor(fire, 1000);
    expect(stored()).toEqual([pictureUrl()]);
  });

  it("stores another view of a busy map soon after the change", async () => {
    const { map, fire } = createMap();
    keepLastFrame(map, { cacheName: "app.lastFrame" });
    await drawFor(fire, 3000);
    window.location.hash = "#/?zoom=17&m=1";
    view.value = 200;
    await drawFor(fire, 1800);
    expect(stored()).toContain(pictureUrl());
    expect(stored()).toHaveLength(2);
  });

  it("stores the start view for the link without a view as well", async () => {
    const { map, fire } = createMap();
    keepLastFrame(map, { cacheName: "app.lastFrame", startHash: "#/" });
    fire("render");
    await vi.advanceTimersByTimeAsync(700);
    expect(stored()).toEqual([pictureUrl("#/"), pictureUrl()]);
  });

  it("stores nothing on a skipped route", async () => {
    window.location.hash = "#/outlet";
    const { map, fire } = createMap();
    keepLastFrame(map, { cacheName: "app.lastFrame", skipRoutes: ["/outlet"] });
    await drawFor(fire, 3000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(stored()).toEqual([]);
  });
});
