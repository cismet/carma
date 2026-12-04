import { describe, expect, it } from "vitest";

import type { Carma3dConfig } from "@carma-mapping/engines/threejs";

import { keepUnchangedCarma3dConfigs } from "./keepUnchangedCarma3dConfigs";

const trees = (layerOpacity = 1): Carma3dConfig => ({
  sourceId: "trees",
  sourceLayer: "trees",
  fields: { colorField: "farbe" },
  layerOpacity,
  skipIn2DLayerIds: ["stamm-dot"],
});

const buildings = (): Carma3dConfig => ({
  sourceId: "buildings",
  sourceLayer: "lod2",
  renderMode: "lod2",
  skipIn2DLayerIds: [],
});

describe("keepUnchangedCarma3dConfigs", () => {
  it("keeps the previous objects and list when a style change left the content alone", () => {
    const previous = [trees(), buildings()];

    const kept = keepUnchangedCarma3dConfigs(previous, [trees(), buildings()]);

    expect(kept).toBe(previous);
  });

  it("takes the new object only for the config whose content changed", () => {
    const previous = [trees(), buildings()];
    const changed = trees(0.5);

    const kept = keepUnchangedCarma3dConfigs(previous, [changed, buildings()]);

    expect(kept[0]).toBe(changed);
    expect(kept[1]).toBe(previous[1]);
  });

  it("drops a config that left the style and adds one that came", () => {
    const previous = [trees()];
    const added = buildings();

    const kept = keepUnchangedCarma3dConfigs(previous, [added]);

    expect(kept).toEqual([added]);
    expect(kept[0]).toBe(added);
  });
});
