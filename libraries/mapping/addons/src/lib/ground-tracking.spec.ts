import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Map as MaplibreMap } from "maplibre-gl";
import { describe, expect, it } from "vitest";

import {
  resumeGroundTracking,
  resumeGroundTrackingOnTerrain,
} from "./ground-tracking";

type FakeMap = {
  _elevationFreeze?: boolean;
  terrain: boolean;
  moving: boolean;
  getTerrain: () => { source: string } | null;
  isMoving: () => boolean;
  on: (type: string, listener: () => void) => void;
  off: (type: string, listener: () => void) => void;
  fire: (type: string) => void;
};

const fakeMap = ({
  freeze,
  terrain = true,
  moving = false,
}: {
  freeze?: boolean;
  terrain?: boolean;
  moving?: boolean;
}) => {
  const listeners = new Map<string, Set<() => void>>();
  const map: FakeMap = {
    _elevationFreeze: freeze,
    terrain,
    moving,
    getTerrain: () => (map.terrain ? { source: "dem" } : null),
    isMoving: () => map.moving,
    on: (type, listener) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    off: (type, listener) => {
      listeners.get(type)?.delete(listener);
    },
    fire: (type) => {
      listeners.get(type)?.forEach((listener) => {
        listener();
      });
    },
  };
  return map;
};

const asMap = (map: FakeMap) => map as unknown as MaplibreMap;

describe("resumeGroundTracking", () => {
  it("lets MapLibre follow the ground again once terrain is on", () => {
    const map = fakeMap({ freeze: true });
    resumeGroundTracking(asMap(map));
    expect(map._elevationFreeze).toBe(false);
  });

  it("leaves a running camera move its hold", () => {
    const map = fakeMap({ freeze: true, moving: true });
    resumeGroundTracking(asMap(map));
    expect(map._elevationFreeze).toBe(true);
  });

  it("leaves the flag alone without terrain", () => {
    const map = fakeMap({ freeze: true, terrain: false });
    resumeGroundTracking(asMap(map));
    expect(map._elevationFreeze).toBe(true);
  });

  it("does not create the flag on a map that never had it", () => {
    const map = fakeMap({});
    resumeGroundTracking(asMap(map));
    expect(map._elevationFreeze).toBeUndefined();
  });
});

describe("resumeGroundTrackingOnTerrain", () => {
  it("resumes on every switch-on of terrain until unsubscribed", () => {
    const map = fakeMap({ freeze: true });
    const unsubscribe = resumeGroundTrackingOnTerrain(asMap(map));

    map.fire("terrain");
    expect(map._elevationFreeze).toBe(false);

    // a later camera move over terrain sets it again
    map._elevationFreeze = true;
    map.fire("terrain");
    expect(map._elevationFreeze).toBe(false);

    map._elevationFreeze = true;
    unsubscribe();
    map.fire("terrain");
    expect(map._elevationFreeze).toBe(true);
  });
});

describe("the MapLibre in use", () => {
  it("still has the flag ground-tracking.ts clears", () => {
    const require = createRequire(import.meta.url);
    const packageDir = dirname(require.resolve("maplibre-gl/package.json"));
    const bundle = readFileSync(
      join(packageDir, "dist", "maplibre-gl.js"),
      "utf8"
    );
    expect(
      bundle,
      "MapLibre no longer has `_elevationFreeze`. From 6.11.1 on ground " +
        "tracking resumes by itself and ground-tracking.ts can go; 6.0 to " +
        "6.11.0 call the flag `elevationFreeze`."
    ).toContain("_elevationFreeze");
  });
});
