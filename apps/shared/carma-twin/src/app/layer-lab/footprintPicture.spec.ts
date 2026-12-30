import type {
  LayerSpecification,
  Map as MaplibreMap,
  StyleSpecification,
} from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl", () => ({
  Map: class {},
  // plain metres, so the boxes below read as metres
  MercatorCoordinate: { fromLngLat: (point: unknown) => point },
}));

import { buildPictureStyle, foregroundBox } from "./footprintPicture";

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

describe("foregroundBox", () => {
  // Screen of 1600 x 1000. The viewer stands 300 m from the lower edge, so
  // half that edge spans 160 m; every row reaches `depth` m further north.
  const view = (depth: (row: number) => number) =>
    ({
      getCanvas: () => ({ clientWidth: 1600, clientHeight: 1000 }),
      unproject: ([x, y]: [number, number]) => {
        const north = depth(1 - y / 1000);
        return { x: (x / 800 - 1) * (160 + north / 2), y: -north };
      },
    } as unknown as MaplibreMap);
  const side = (box: ReturnType<typeof foregroundBox>) =>
    box ? box.maxX - box.minX : NaN;

  it("covers the lower part of the screen", () => {
    const box = foregroundBox(view((row) => row * 200));
    // 0.75 of the screen: 150 m deep, 2 x 235 m wide
    expect(side(box)).toBeCloseTo(470 * 1.15, 0);
    expect(box?.minY).toBeLessThan(-150);
    expect(box?.maxY).toBeGreaterThan(0);
  });

  it("stays near the viewer when the screen reaches the horizon", () => {
    const box = foregroundBox(view((row) => 20000 * row ** 4));
    expect(side(box)).toBeLessThan(2 * 300 * 1.15 + 1);
    expect(box?.maxY).toBeGreaterThan(0);
  });
});
