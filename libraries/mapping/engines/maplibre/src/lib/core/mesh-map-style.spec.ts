import { describe, expect, it } from "vitest";

import { isMeshMapStyleLayerHidden } from "./mesh-map-style";

describe("isMeshMapStyleLayerHidden", () => {
  it("hides flat style layers under the mesh presentation", () => {
    expect(
      isMeshMapStyleLayerHidden({
        id: "poi-dot",
        type: "circle",
        source: "poi",
      })
    ).toBe(true);
  });

  it("keeps a layer that stands in for a 3D layer, so its 3D objects stay", () => {
    expect(
      isMeshMapStyleLayerHidden({
        id: "stamm-dot",
        type: "circle",
        source: "einzelbaum",
        metadata: { carmaConf: { "3d": { skipIn2D: true } } },
      })
    ).toBe(false);
  });

  it("still hides a layer whose 3D configuration does not stand in for it", () => {
    expect(
      isMeshMapStyleLayerHidden({
        id: "stamm-config",
        type: "circle",
        source: "einzelbaum",
        metadata: { carmaConf: { "3d": { viewportPadding: 0.2 } } },
      })
    ).toBe(true);
  });

  it("leaves point labels to the label rules", () => {
    expect(
      isMeshMapStyleLayerHidden({
        id: "poi-label",
        type: "symbol",
        source: "poi",
      })
    ).toBe(false);
  });
});
