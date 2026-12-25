import { describe, expect, it } from "vitest";

import {
  getMeshGroundStyleUrl,
  isMeshGroundLayer,
  markMeshGroundStyle,
} from "./mesh-ground-style";
import { isMeshMapStyleLayerHidden } from "./mesh-map-style";

describe("mesh ground style", () => {
  it("reads the ground from the 3d block of a mesh style", () => {
    const style = (ground: unknown) => ({
      metadata: { carmaConf: { "3d": { ground } } },
    });
    expect(getMeshGroundStyleUrl(style("https://x/style.json"))).toBe(
      "https://x/style.json"
    );
    expect(getMeshGroundStyleUrl(style(""))).toBeUndefined();
    expect(getMeshGroundStyleUrl(style(true))).toBeUndefined();
    expect(getMeshGroundStyleUrl({ metadata: {} })).toBeUndefined();
    expect(getMeshGroundStyleUrl(null)).toBeUndefined();
  });

  it("keeps marked fills drawn under a mesh, and only those", () => {
    const fill = {
      id: "boden",
      type: "fill" as const,
      source: "boden",
      metadata: { note: "kept" },
    };
    const [marked] = markMeshGroundStyle({
      version: 8,
      sources: {},
      layers: [fill],
    }).layers;

    expect(marked.metadata).toMatchObject({ note: "kept" });
    expect(isMeshGroundLayer(marked)).toBe(true);
    expect(isMeshMapStyleLayerHidden(marked as typeof fill)).toBe(false);
    expect(isMeshMapStyleLayerHidden(fill)).toBe(true);
  });
});
