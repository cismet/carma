import type { Map as MaplibreMap } from "maplibre-gl";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildLatheInstances } from "./factories/LatheFactory";
import { buildGenericLayer, recolorGenericLayer } from "./GenericThreeLayer";
import type { Carma3dConfig, MappedFeature } from "./types";

const config: Carma3dConfig = {
  sourceId: "trees",
  sourceLayer: "trees",
  mapCenter: [7.2, 51.2],
  defaultType: "CONICAL",
  fields: { colorField: "ndvi_2023" },
  trunkColors: ["#5c3a1e"],
  typeMap: {
    CONICAL: {
      profileName: "conical",
      defaultColor: "#1f5f1f",
      baseDims: { height: 10, radius: 3 },
      trunkFrac: 0.3,
    },
  },
};

const sourceFeature = (id: string, ndvi2023: string, ndvi2024: string) => ({
  id,
  properties: { ndvi_2023: ndvi2023, ndvi_2024: ndvi2024 },
  source: "trees",
  sourceLayer: "trees",
  geometry: null,
});

const mapped = (sourceIndex: number, lng: number, color: string): MappedFeature => ({
  type: "CONICAL",
  lng,
  lat: 51.2,
  elevation: 0,
  heightVar: 1,
  diameterVar: 1,
  rotation: 0,
  color,
  ring: null,
  heightMax: 10,
  radiusMax: 3,
  _sourceIndex: sourceIndex,
});

const buildTwoTrees = () => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const layer = buildGenericLayer(config, buildLatheInstances, "trees-3d");
  layer.scene = new THREE.Scene();
  layer.map = { triggerRepaint: vi.fn() } as unknown as MaplibreMap;
  layer._sourceFeatures = [
    sourceFeature("a", "#ff0000", "#00ff00"),
    sourceFeature("b", "#0000ff", "#ffff00"),
  ];
  layer._features = [mapped(0, 7.2, "#ff0000"), mapped(1, 7.2001, "#0000ff")];
  layer._lastColorField = "ndvi_2023";
  layer.rebuild();
  const crowns = layer.scene.children.find(
    (child) =>
      (child as THREE.InstancedMesh).isInstancedMesh &&
      (child as THREE.InstancedMesh).geometry.type === "LatheGeometry"
  ) as THREE.InstancedMesh;
  return { layer, crowns };
};

const colorAt = (mesh: THREE.InstancedMesh, index: number): string => {
  const color = new THREE.Color();
  mesh.getColorAt(index, color);
  return `#${color.getHexString()}`;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recolorGenericLayer", () => {
  it("repaints the crowns from the new colour field without building them again", () => {
    const { layer, crowns } = buildTwoTrees();
    layer._config = { ...config, fields: { colorField: "ndvi_2024" } };

    expect(recolorGenericLayer(layer)).toBe(true);

    expect(layer.scene.children).toContain(crowns);
    expect(colorAt(crowns, 0)).toBe("#00ff00");
    expect(colorAt(crowns, 1)).toBe("#ffff00");
    expect(layer._lastColorField).toBe("ndvi_2024");
    expect(layer._features.map((feature) => feature.color)).toEqual([
      "#00ff00",
      "#ffff00",
    ]);
  });

  it("keeps a selected crown highlighted and gives it its new colour once deselected", () => {
    const { layer, crowns } = buildTwoTrees();
    layer.highlight(1);
    const highlight = colorAt(crowns, 1);
    layer._config = { ...config, fields: { colorField: "ndvi_2024" } };

    recolorGenericLayer(layer);

    expect(colorAt(crowns, 1)).toBe(highlight);
    expect(layer._highlightedFeatureId).toBe("b");
    layer.unhighlight();
    expect(colorAt(crowns, 1)).toBe("#ffff00");
  });

  it("reports false while there are no crowns to repaint", () => {
    const layer = buildGenericLayer(config, buildLatheInstances, "trees-3d");
    layer.scene = new THREE.Scene();

    expect(recolorGenericLayer(layer)).toBe(false);
  });
});
