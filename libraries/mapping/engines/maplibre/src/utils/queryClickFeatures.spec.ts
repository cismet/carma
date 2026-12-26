import { describe, expect, it, vi } from "vitest";
import type { MapGeoJSONFeature, Map as MaplibreMap, Point } from "maplibre-gl";

vi.mock("maplibre-gl", () => ({
  default: {
    Point: class {
      constructor(public x: number, public y: number) {}
    },
  },
}));

import { queryClickFeatures, queryNearbyLines } from "./queryClickFeatures";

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
