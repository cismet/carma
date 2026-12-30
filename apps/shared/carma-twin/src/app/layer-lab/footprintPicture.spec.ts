import type {
  LayerSpecification,
  Map as MaplibreMap,
  StyleSpecification,
} from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

vi.mock("maplibre-gl", () => ({
  Map: class {},
  // plain metres, so the boxes below read as metres
  MercatorCoordinate: class {
    static fromLngLat = (point: unknown) => point;
    constructor(private x: number, private y: number) {}
    toLngLat = () => ({ lng: this.x, lat: -this.y });
  },
}));
// the library's index starts the whole map engine; its own spec covers these
vi.mock("@carma-mapping/engines/maplibre", () => ({
  createNonTiledImageSource: () => ({
    type: "image",
    url: "",
    coordinates: [],
  }),
  readNonTiledRequest: ({ metadata }: { metadata?: { wms?: string } }) =>
    metadata?.wms,
  nonTiledImageFor: (
    wms: string,
    box: Record<"west" | "south" | "east" | "north", number>,
    width: number
  ) => ({
    url: `${wms}?width=${width}`,
    coordinates: [
      [box.west, box.north],
      [box.east, box.north],
      [box.east, box.south],
      [box.west, box.south],
    ],
  }),
}));

import {
  buildPictureStyle,
  foregroundBox,
  viewReachesBeyond,
  withPictureImages,
} from "./footprintPicture";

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

describe("layers that come as one image", () => {
  const parcels = (url: string) =>
    ({
      getStyle: () => ({
        ...style,
        sources: {
          ...style.sources,
          parcels: { type: "image", url, coordinates: [] },
        },
        layers: [
          ...style.layers,
          {
            id: "parcels",
            type: "raster",
            source: "parcels",
            metadata: { wms: "https://example.org/wms" },
          },
        ],
      }),
    } as unknown as MaplibreMap);
  const picture = (url: string) => {
    const built = buildPictureStyle(parcels(url), (l) => l.id !== "s", false);
    if (!built) throw new Error("no picture style");
    return built;
  };

  it("do not make a new picture when the map loads another image", () => {
    expect(picture("https://example.org/a")).toEqual(
      picture("https://example.org/b")
    );
  });

  it("get their own image over the picture's ground", () => {
    const built = picture("https://example.org/a");
    const box = { minX: 7, minY: -51.01, maxX: 7.01, maxY: -51 };
    const { sources } = withPictureImages(built, box, 1024);
    expect(sources.parcels).toMatchObject({
      type: "image",
      url: expect.stringContaining("width=1024") as unknown,
      coordinates: [
        [7, 51.01],
        [7.01, 51.01],
        [7.01, 51],
        [7, 51],
      ],
    });
    expect(sources.noise).toBe(built.sources.noise);
  });

  it("leave a picture without them as it is", () => {
    const built = buildPictureStyle(map, only("noise"), false);
    if (!built) throw new Error("no picture style");
    const box = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    expect(withPictureImages(built, box, 1024)).toBe(built);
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

describe("viewReachesBeyond", () => {
  // The camera stands above 0/0; the screen's upper edge lies `depth` m north.
  const view = (depth: number) =>
    ({
      transform: {
        getCameraLngLat: () => ({
          x: 0,
          y: 0,
          meterInMercatorCoordinateUnits: () => 1,
        }),
      },
      getCanvas: () => ({ clientWidth: 1600, clientHeight: 1000 }),
      unproject: ([x, y]: [number, number]) => ({
        x: (x / 800 - 1) * 200,
        y: -(1 - y / 1000) * depth,
      }),
    } as unknown as MaplibreMap);

  it("needs no far picture while all ground in view is near", () => {
    expect(viewReachesBeyond(view(700), 2000)).toBe(false);
    expect(viewReachesBeyond(view(1900), 2000)).toBe(false);
  });

  it("needs one as soon as the view goes on behind it", () => {
    expect(viewReachesBeyond(view(3000), 2000)).toBe(true);
    expect(viewReachesBeyond(view(50000), 2000)).toBe(true);
  });
});
