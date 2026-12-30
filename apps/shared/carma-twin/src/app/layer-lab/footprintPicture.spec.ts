import type {
  LayerSpecification,
  Map as MaplibreMap,
  StyleSpecification,
} from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl", () => ({ Map: class {}, MercatorCoordinate: class {} }));

import { buildPictureStyle } from "./footprintPicture";

const style = {
  version: 8,
  sources: {
    areas: { type: "vector", tiles: [] },
    noise: { type: "raster", tiles: [] },
    streets: { type: "vector", tiles: [] },
  },
  layers: [
    {
      id: "noise",
      type: "raster",
      source: "noise",
      paint: { "raster-opacity": 0.75, "raster-opacity-transition": {} },
    },
    {
      id: "areas",
      type: "fill",
      source: "areas",
      "source-layer": "areas",
      paint: { "fill-color": "red", "fill-opacity": 0.5 },
    },
    { id: "streets", type: "line", source: "streets", "source-layer": "s" },
  ],
} as unknown as StyleSpecification;
const map = { getStyle: () => style } as unknown as MaplibreMap;
const only = (id: string) => (layer: LayerSpecification) => layer.id === id;

describe("buildPictureStyle", () => {
  it("loads a prepared layer unseen and shows it by its paint alone", () => {
    const prepared = buildPictureStyle(
      map,
      only("noise"),
      false,
      false,
      only("areas")
    );
    expect(prepared?.layers.map(({ id, paint }) => [id, paint])).toEqual([
      ["noise", { "raster-opacity": 0.75, "raster-fade-duration": 0 }],
      ["areas", { "fill-color": "red", "fill-opacity": 0 }],
    ]);

    const shown = buildPictureStyle(map, (l) => l.id !== "streets", false);
    expect(shown?.sources).toEqual(prepared?.sources);
    expect(shown?.layers.map(({ id }) => id)).toEqual(["noise", "areas"]);
    expect(shown?.layers[1].paint).toEqual({
      "fill-color": "red",
      "fill-opacity": 0.5,
    });
  });
});
