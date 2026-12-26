import { describe, expect, it } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import {
  isTerrainShadingStyleLayer,
  markBakedLightingStyle,
  prepareTerrainDrapeStyle,
} from "../core/terrain-map-style";

describe("terrain albedo style preparation", () => {
  it("removes unused baked relief before installation, preserving DEM and imagery", () => {
    const style: StyleSpecification = {
      version: 8,
      sources: {
        dem: { type: "raster-dem", tiles: ["/dem"] },
        relief: { type: "raster", tiles: ["/relief"] },
        imagery: { type: "raster", tiles: ["/imagery"] },
      },
      terrain: { source: "dem" },
      layers: [
        { id: "Schummerung_Comb", type: "raster", source: "relief" },
        { id: "slope", type: "hillshade", source: "dem" },
        { id: "aerial", type: "raster", source: "imagery" },
      ],
    };
    const result = prepareTerrainDrapeStyle(style);
    expect(result.layers.map(({ id }) => id)).toEqual(["aerial"]);
    expect(Object.keys(result.sources)).toEqual(["dem", "imagery"]);
    expect(style.layers).toHaveLength(3);
    expect(style.sources.relief).toBeDefined();
    expect(prepareTerrainDrapeStyle(result)).toEqual(result);
  });
});

describe("baked lighting declaration", () => {
  // shaped like tiles.cismet.de/lod2_3d_hell/lod2-3d-hell.style.json
  const lod2Style: StyleSpecification = {
    version: 8,
    sources: {
      lod2_3d_hell: { type: "vector", tiles: ["/lod2/{z}/{x}/{y}.pbf"] },
    },
    layers: [
      {
        id: "lod2_3d_hell",
        type: "background",
        metadata: {
          carmaConf: {
            "3d": {
              renderMode: "tiles3d",
              tilesetUrl: "/lod2_3d_hell/tileset.json",
              outline: false,
            },
          },
        },
      },
      {
        id: "lod2_3d_hell-schatten",
        type: "fill",
        source: "lod2_3d_hell",
        "source-layer": "schatten",
        metadata: { carmaConf: { nonSelectable: true } },
      },
    ],
  };

  it("marks the tileset for clay and its other layers as baked shadow", () => {
    const result = markBakedLightingStyle(lod2Style);
    const [tilesetLayer, shadowLayer] = result.layers;
    expect(tilesetLayer.metadata).toEqual({
      carmaConf: {
        "3d": {
          renderMode: "tiles3d",
          tilesetUrl: "/lod2_3d_hell/tileset.json",
          outline: false,
          bakedLighting: true,
          shadowBuildingStyle: true,
        },
      },
    });
    expect(shadowLayer.metadata).toEqual({
      carmaConf: { nonSelectable: true, bakedLighting: true },
    });
    // the input stays as it was
    expect(lod2Style.layers[1].metadata).toEqual({
      carmaConf: { nonSelectable: true },
    });
  });

  it("treats baked shadow layers as relief that the sun replaces", () => {
    const shadowLayer = lod2Style.layers[1] as Parameters<
      typeof isTerrainShadingStyleLayer
    >[0];
    expect(isTerrainShadingStyleLayer(shadowLayer)).toBe(false);
    const marked = markBakedLightingStyle(lod2Style).layers[1] as Parameters<
      typeof isTerrainShadingStyleLayer
    >[0];
    expect(isTerrainShadingStyleLayer(marked)).toBe(true);
  });
});
