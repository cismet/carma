// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  guardCollisionIndex,
  installSymbolBehindCameraGuard,
} from "./symbol-behind-camera-guard";

type PlacedBox = { box: number[]; placeable: boolean };
type CollisionIndex = {
  placeCollisionBox: (...args: unknown[]) => PlacedBox;
};
type Placement = { collisionIndex: CollisionIndex; setStale: () => void };
type Style = {
  placement: Placement;
  _updatePlacement: (...args: unknown[]) => void;
};

const WIDTH = 1280;
const HEIGHT = 800;

const transform = {
  width: WIDTH,
  height: HEIGHT,
  pitch: 55,
  zoom: 14,
  center: { lng: 0, lat: 0 },
  cameraToCenterDistance: 1000,
  getPitchedTextCorrection: () => 1,
  clone: () => transform,
};

// x to the right, y towards the camera, which stands at y = 1000: the distance
// from it is 1000 - y, and what lies behind it gets a negative one
const projection = new Float64Array(16);
projection[0] = 1;
projection[5] = -1;
projection[7] = -1;
projection[15] = 1000;

const TILE = { overscaledZ: 14 };

/** A 20 by 20 symbol lying on the ground, placed by MapLibre's own code. */
const placeAt = (index: CollisionIndex, y: number) =>
  index.placeCollisionBox(
    { anchorPointX: 0, anchorPointY: y, x1: -10, y1: -10, x2: 10, y2: 10 },
    "always",
    1,
    TILE,
    { canonical: TILE, wrap: 0 },
    true,
    true,
    [0, 0],
    undefined,
    undefined,
    undefined,
    projection
  );

describe("symbolBehindCameraGuard on the shipped MapLibre", () => {
  let index: CollisionIndex;

  beforeAll(async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "" }));
    vi.stubGlobal("ImageData", class {});
    vi.stubGlobal(
      "Worker",
      class {
        addEventListener() {}
        removeEventListener() {}
        postMessage() {}
        terminate() {}
      }
    );
    const { Map } = (await import("maplibre-gl")).default;
    const host = Object.assign(Object.create(Map.prototype), {
      _requestManager: {},
      migrateProjection: () => undefined,
      setTerrain: () => undefined,
    }) as { style: Style; _lazyInitEmptyStyle: () => void };
    host._lazyInitEmptyStyle();
    host.style._updatePlacement(transform, false, 0, true, true);
    index = host.style.placement.collisionIndex;
  });

  it("keeps a symbol below the camera from covering the screen", () => {
    // MapLibre itself: the anchor is 5 before the camera, one edge behind it
    const before = placeAt(index, 995);
    expect(before.placeable).toBe(true);
    expect(before.box[3] - before.box[1]).toBeGreaterThan(HEIGHT);
    const inView = placeAt(index, 0);

    expect(guardCollisionIndex(index)).toBe(true);

    expect(placeAt(index, 995).placeable).toBe(false);
    expect(placeAt(index, 0)).toEqual(inView);
    expect(inView.placeable).toBe(true);
  });

  it("patches the class only once", () => {
    guardCollisionIndex(index);
    expect(guardCollisionIndex(index)).toBe(false);
  });
});

describe("installSymbolBehindCameraGuard", () => {
  it("waits for the first placement and has it redone", () => {
    const listeners = new Set<() => void>();
    const setStale = vi.fn();
    const triggerRepaint = vi.fn();
    const map = {
      style: {} as { placement?: Placement },
      on: (_: string, listener: () => void) => listeners.add(listener),
      off: (_: string, listener: () => void) => listeners.delete(listener),
      triggerRepaint,
    };
    const render = () => [...listeners].forEach((listener) => listener());
    const collisionIndex = Object.create({
      placeCollisionBox: () => ({ placeable: true }),
      projectAndGetPerspectiveRatio: () => ({ signedDistanceFromCamera: 1 }),
    }) as CollisionIndex;

    installSymbolBehindCameraGuard(map as unknown as MaplibreMap);
    render();
    expect(setStale).not.toHaveBeenCalled();

    map.style.placement = { collisionIndex, setStale };
    render();
    render();
    expect(setStale).toHaveBeenCalledTimes(1);
    expect(triggerRepaint).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });
});
