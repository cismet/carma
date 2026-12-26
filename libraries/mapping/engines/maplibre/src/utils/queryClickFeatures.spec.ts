import { describe, expect, it, vi } from "vitest";
import type { MapGeoJSONFeature, Map as MaplibreMap, Point } from "maplibre-gl";

vi.mock("maplibre-gl", () => ({
  default: {
    Point: class {
      constructor(public x: number, public y: number) {}
    },
  },
}));

import {
  queryClickFeatures,
  queryDrawnFeatures,
  queryFeaturesAt,
  queryNearbyLines,
} from "./queryClickFeatures";

const click = { x: 100, y: 200 } as Point;
const MOVED = { x: 100, y: 80 };

const hitOf = (id: string, type: string) =>
  ({ id, layer: { id, type } } as unknown as MapGeoJSONFeature);

const createMap = (
  layerTypes: Record<string, string>,
  { terrain = true, fail = false } = {}
) => {
  const terrainRef = terrain ? { name: "terrain" } : null;
  const calls: Array<{ x: number; y: number; layers?: string[] }> = [];
  const screenPointToMercatorCoordinate = () => "on terrain";
  const map = {
    terrain: terrainRef,
    style: { tileManagers: { a: { terrain: terrainRef } } },
    transform: {
      _helper: { _elevation: 328 },
      _calcMatrices: vi.fn(),
      screenPointToMercatorCoordinate,
      screenPointToMercatorCoordinateAtZ: () => "flat",
    },
    getTerrain: () => terrainRef,
    getLayersOrder: () => Object.keys(layerTypes),
    getLayer: (id: string) => ({ id, type: layerTypes[id] }),
    unproject: () => ({ lng: 7.2, lat: 51.25 }),
    project: () => MOVED,
    queryRenderedFeatures: (
      { x, y }: Point,
      options?: { layers?: string[] }
    ) => {
      calls.push({ x, y, layers: options?.layers });
      if (options?.layers && fail) throw new Error("query failed");
      return (options?.layers ?? Object.keys(layerTypes))
        .map((id) => hitOf(id, layerTypes[id]))
        .reverse();
    },
  };
  return {
    map: map as unknown as MaplibreMap,
    internals: map,
    terrainRef,
    screenPointToMercatorCoordinate,
    calls,
  };
};

describe("queryClickFeatures", () => {
  it("asks at the clicked pixel on terrain without extruded areas", () => {
    const { map, calls } = createMap({ line: "line", arrows: "symbol" });
    const hits = queryClickFeatures(map, click);
    expect(calls).toEqual([{ x: 100, y: 200, layers: undefined }]);
    expect(hits.map((hit) => hit.id)).toEqual(["arrows", "line"]);
  });

  it("asks only once without terrain", () => {
    const { map, calls } = createMap(
      { line: "line", houses: "fill-extrusion" },
      { terrain: false }
    );
    queryClickFeatures(map, click);
    expect(calls).toHaveLength(1);
  });

  it("asks for extruded areas on flat ground and keeps the drawing order", () => {
    const { map, calls } = createMap({
      line: "line",
      houses: "fill-extrusion",
      arrows: "symbol",
    });
    const hits = queryClickFeatures(map, click);
    expect(calls).toEqual([
      { x: 100, y: 200, layers: undefined },
      { ...MOVED, layers: ["houses"] },
    ]);
    expect(hits.map((hit) => hit.id)).toEqual(["arrows", "houses", "line"]);
  });

  it("puts the terrain back when the flat query throws", () => {
    const { map, internals, terrainRef, screenPointToMercatorCoordinate } =
      createMap({ houses: "fill-extrusion" }, { fail: true });
    expect(() => queryClickFeatures(map, click)).toThrow("query failed");
    expect(internals.terrain).toBe(terrainRef);
    expect(internals.style.tileManagers.a.terrain).toBe(terrainRef);
    expect(internals.transform._helper._elevation).toBe(328);
    expect(internals.transform.screenPointToMercatorCoordinate).toBe(
      screenPointToMercatorCoordinate
    );
  });
});

type Box = { id: string; x1: number; y1: number; x2: number; y2: number };

describe("queryDrawnFeatures", () => {
  const createSymbolMap = (boxes: Box[], fail = false) => {
    const gridOf = (content: Box[]) => ({ query: () => content });
    const collisionIndex = { grid: gridOf(boxes), ignoredGrid: gridOf([]) };
    const map = {
      transform: { width: 1280, height: 800 },
      style: { placement: { collisionIndex } },
      queryRenderedFeatures: () => {
        if (fail) throw new Error("query failed");
        return [
          ...collisionIndex.grid.query(),
          ...collisionIndex.ignoredGrid.query(),
        ].map(({ id }) => hitOf(id, "symbol"));
      },
    };
    return { map: map as unknown as MaplibreMap, collisionIndex };
  };

  const drawn = { id: "drawn", x1: 90, y1: 190, x2: 110, y2: 210 };
  // measured below the camera on a map tilted by 59 degrees
  const belowCamera = {
    id: "below camera",
    x1: -6008983,
    y1: -369379,
    x2: 917741,
    y2: 2408920,
  };

  it("leaves out a symbol whose box is larger than the map", () => {
    const { map } = createSymbolMap([belowCamera, drawn]);
    const hits = queryDrawnFeatures(map, click);
    expect(hits.map((hit) => hit.id)).toEqual(["drawn"]);
  });

  it("puts MapLibre's lookup back, also when the query throws", () => {
    const { map, collisionIndex } = createSymbolMap([belowCamera], true);
    const { query } = collisionIndex.grid;
    expect(() => queryDrawnFeatures(map, click)).toThrow("query failed");
    expect(collisionIndex.grid.query).toBe(query);
  });
});

describe("queryFeaturesAt", () => {
  it("finds the street at the place, not the ones behind the camera", () => {
    // MapLibre's boxes for two street arrows behind the camera, map tilted by
    // 55 degrees at 51.25857 / 7.145082, and one arrow at the place itself
    const boxes: Box[] = [
      { id: "6347", x1: -13662487, y1: -5017295, x2: 32524526, y2: 11906292 },
      { id: "5321", x1: -5433711, y1: -1676314, x2: 2212486, y2: 684293 },
      { id: "6589", x1: 630, y1: 390, x2: 650, y2: 410 },
      { id: "elsewhere", x1: 10, y1: 10, x2: 30, y2: 30 },
    ];
    const grid = {
      query: (x: number, y: number) =>
        boxes.filter(
          ({ x1, y1, x2, y2 }) => x1 <= x && x <= x2 && y1 <= y && y <= y2
        ),
    };
    const map = {
      transform: { width: 1280, height: 800 },
      style: {
        placement: {
          collisionIndex: { grid, ignoredGrid: { query: () => [] } },
        },
      },
      project: ([lng, lat]: [number, number]) =>
        lng === 7.145082 && lat === 51.25857
          ? { x: 640, y: 400 }
          : { x: 0, y: 0 },
      queryRenderedFeatures: ({ x, y }: Point) =>
        grid.query(x, y).map(({ id }) => hitOf(id, "symbol")),
    } as unknown as MaplibreMap;

    const hits = queryFeaturesAt(map, [7.145082, 51.25857]);
    expect(hits.map((hit) => hit.id)).toEqual(["6589"]);
  });
});

describe("queryNearbyLines", () => {
  // lines running straight down the map at these x positions
  const createLineMap = (lines: Record<string, number>) => {
    const types: Record<string, string> = { area: "fill" };
    for (const id of Object.keys(lines)) types[id] = "line";
    const map = {
      getLayersOrder: () => Object.keys(types),
      getLayer: (id: string) => ({ id, type: types[id] }),
      queryRenderedFeatures: (
        [from, to]: [Point, Point],
        { layers }: { layers: string[] }
      ) =>
        layers
          .filter((id) => lines[id] >= from.x && lines[id] <= to.x)
          .map((id) => hitOf(id, types[id])),
    };
    return map as unknown as MaplibreMap;
  };
  const near = (
    lines: Record<string, number>,
    accepts: (hit: MapGeoJSONFeature) => boolean = () => true
  ) =>
    queryNearbyLines(createLineMap(lines), click, accepts).map((hit) => hit.id);

  it("takes the nearest line within reach", () => {
    expect(near({ far: 107, near: 97 })).toEqual(["near"]);
  });

  it("finds nothing beyond 8 pixels", () => {
    expect(near({ line: 109 })).toEqual([]);
  });

  it("goes past lines that cannot be selected", () => {
    const accepts = (hit: MapGeoJSONFeature) => hit.id !== "base map road";
    expect(near({ "base map road": 101, line: 106 }, accepts)).toEqual([
      "line",
    ]);
  });
});
