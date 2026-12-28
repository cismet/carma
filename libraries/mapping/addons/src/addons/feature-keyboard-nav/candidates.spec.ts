import type { MapGeoJSONFeature } from "maplibre-gl";
import { describe, expect, it } from "vitest";

import { buildCandidates } from "./candidates";

const parcel = (id: number, metadata: Record<string, unknown>) =>
  ({
    id,
    source: "alkis",
    sourceLayer: "parcel",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
        ],
      ],
    },
    layer: { id: `parcel-${id}`, metadata },
  } as unknown as MapGeoJSONFeature);

const idsOf = (features: MapGeoJSONFeature[]) =>
  buildCandidates(features, {
    requireCatalogLayer: true,
    maxCandidates: 10,
  }).candidates.map(({ feature }) => feature.id);

describe("buildCandidates", () => {
  it("passes over the background, which has a layer id but cannot be selected", () => {
    expect(
      idsOf([
        parcel(1, {
          "layer-id": "bg-stadtplan_vector",
          carmaConf: { nonSelectable: true },
        }),
        parcel(2, { "layer-id": "wuppAlkis:flurstuecke" }),
      ])
    ).toEqual([2]);
  });

  it("keeps a feature that a selectable layer draws as well", () => {
    expect(
      idsOf([
        parcel(1, { "layer-id": "a", carmaConf: { nonSelectable: true } }),
        parcel(1, { "layer-id": "a" }),
      ])
    ).toEqual([1]);
  });
});
