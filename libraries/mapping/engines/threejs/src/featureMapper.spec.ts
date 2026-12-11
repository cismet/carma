import { describe, expect, it } from "vitest";

import { mapFeatures } from "./featureMapper";
import type { Carma3dConfig } from "./types";

const config: Carma3dConfig = {
  sourceId: "trees",
  sourceLayer: "trees",
  defaultType: "ROUND",
  fields: {},
  typeMap: {
    ROUND: {
      profileName: "round",
      defaultColor: "#1f5f1f",
      baseDims: { height: 10, radius: 3 },
      trunkFrac: 0.3,
    },
  },
};

const tree = (lng: number, lat: number) => ({
  properties: {},
  geometry: { type: "Point", coordinates: [lng, lat] },
});

describe("mapFeatures", () => {
  it("turns a tree the same way on every build, whatever the order of the tiles", () => {
    const first = mapFeatures([tree(7.2, 51.2), tree(7.2001, 51.2)], config);
    const again = mapFeatures([tree(7.2001, 51.2), tree(7.2, 51.2)], config);

    expect(again[1].rotation).toBe(first[0].rotation);
    expect(again[0].rotation).toBe(first[1].rotation);
  });

  it("turns neighbouring trees differently", () => {
    const rotations = mapFeatures(
      [tree(7.2, 51.2), tree(7.20001, 51.2), tree(7.2, 51.20001)],
      config
    ).map((f) => f.rotation);

    expect(new Set(rotations).size).toBe(3);
    for (const rotation of rotations) {
      expect(rotation).toBeGreaterThanOrEqual(0);
      expect(rotation).toBeLessThan(Math.PI * 2);
    }
  });
});
