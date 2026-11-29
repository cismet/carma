import type maplibregl from "maplibre-gl";
import { describe, expect, it } from "vitest";

import type { Tiles3dRaycastResult } from "../lib/runtime/integrations/three-tiles-runtime-types";
import { synthesizeTiles3dSourceFeature } from "./tiles3dSelection";

const TILESET_URL = "https://tiles.example/lod2/tileset.json";

const mapWithStyle = (featureSource?: Record<string, unknown>) =>
  ({
    getStyle: () => ({
      sources: {},
      layers: [
        {
          id: "bg3d-0-lod2",
          type: "background",
          metadata: {
            "layer-id": "bg3d-0",
            carmaConf: {
              "3d": {
                renderMode: "tiles3d",
                tilesetUrl: TILESET_URL,
                ...(featureSource ? { featureSource } : {}),
              },
            },
          },
        },
      ],
    }),
  } as unknown as maplibregl.Map);

const hitOn = (properties: Record<string, unknown>) =>
  ({ features: [{ properties }] } as unknown as Tiles3dRaycastResult);

const clickedAt = { lng: 7.2, lat: 51.27 };

describe("synthesizeTiles3dSourceFeature", () => {
  it("gives a building its id from the declared property while the vector source is absent", () => {
    const map = mapWithStyle({
      source: "lod2_data",
      sourceLayer: "building",
      idProperty: "building_id",
    });

    const first = synthesizeTiles3dSourceFeature(
      map,
      TILESET_URL,
      hitOn({ building_id: "DENW1" }),
      clickedAt
    );
    const second = synthesizeTiles3dSourceFeature(
      map,
      TILESET_URL,
      hitOn({ building_id: "DENW2" }),
      clickedAt
    );

    expect(first.source).toBe("");
    expect(first.id).toBe("DENW1");
    expect(second.id).toBe("DENW2");
    expect(first.twinIds).toEqual([]);
  });

  it("leaves the id out where the style names no id property", () => {
    const feature = synthesizeTiles3dSourceFeature(
      mapWithStyle(),
      TILESET_URL,
      hitOn({ building_id: "DENW1" }),
      clickedAt
    );

    expect(feature).not.toHaveProperty("id");
  });
});
