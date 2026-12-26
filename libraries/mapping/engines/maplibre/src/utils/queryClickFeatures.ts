import maplibregl from "maplibre-gl";
import type { MapGeoJSONFeature, Map as MaplibreMap, Point } from "maplibre-gl";

const EXTRUSION = "fill-extrusion";

type TerrainHolder = { terrain: unknown };

type SymbolBox = { x1: number; y1: number; x2: number; y2: number };

type SymbolGrid = { query: (...bounds: number[]) => SymbolBox[] };

/** The parts of MapLibre the flat query below reaches into. */
type MapInternals = {
  terrain: unknown;
  transform: {
    width: number;
    height: number;
    _helper: { _elevation: number };
    _calcMatrices: () => void;
    screenPointToMercatorCoordinate: (
      point: unknown,
      terrain?: unknown
    ) => unknown;
    screenPointToMercatorCoordinateAtZ: (point: unknown) => unknown;
  };
  style?: {
    tileManagers?: Record<string, TerrainHolder>;
    placement?: {
      collisionIndex?: { grid: SymbolGrid; ignoredGrid: SymbolGrid };
    };
  };
};

/**
 * MapLibre's own query without symbols that are not on screen. On a tilted map
 * the ground below the camera lies in the camera plane, where projecting a
 * symbol divides by almost zero: MapLibre stores a box of up to millions of
 * pixels for it, and that box answers a click anywhere on the map. No drawn
 * symbol is larger than the map, so such boxes are left out.
 */
export const queryDrawnFeatures = (
  map: MaplibreMap,
  point: Point
): MapGeoJSONFeature[] => {
  const { style, transform } = map as unknown as MapInternals;
  const index = style?.placement?.collisionIndex;
  if (!index) return map.queryRenderedFeatures(point);

  const { width, height } = transform;
  const grids = [index.grid, index.ignoredGrid];
  const queries = grids.map((grid) => grid.query);
  try {
    grids.forEach((grid, i) => {
      grid.query = (...bounds) =>
        queries[i]
          .apply(grid, bounds)
          .filter(
            ({ x1, y1, x2, y2 }) => x2 - x1 <= width && y2 - y1 <= height
          );
    });
    return map.queryRenderedFeatures(point);
  } finally {
    grids.forEach((grid, i) => {
      grid.query = queries[i];
    });
  }
};

/**
 * The features drawn at a place, e.g. the one an address search found, topmost
 * first.
 */
export const queryFeaturesAt = (
  map: MaplibreMap,
  lngLat: [number, number]
): MapGeoJSONFeature[] => queryDrawnFeatures(map, map.project(lngLat));

/**
 * Queries extruded areas as if the ground were flat: with terrain on,
 * MapLibre tests them against matrices that carry the terrain's height and
 * misses. Terrain is taken off for the query, the click moved to where its
 * ground point lies on the flat map, and everything put back.
 *
 * Only for extruded areas. Symbols are looked up at the screen position they
 * were placed at, on the terrain, so the moved click finds another one.
 */
const queryExtrusionsOnFlatGround = (
  map: MaplibreMap,
  point: Point,
  layers: string[]
): MapGeoJSONFeature[] => {
  const internals = map as unknown as MapInternals;
  const { terrain, transform } = internals;
  const lngLat = map.unproject(point);
  const elevation = transform._helper._elevation;
  const screenPointToMercator = transform.screenPointToMercatorCoordinate;
  const tileManagers = Object.values(
    internals.style?.tileManagers ?? {}
  ).filter((tileManager) => tileManager.terrain);

  try {
    transform._helper._elevation = 0;
    transform._calcMatrices();
    internals.terrain = null;
    for (const tileManager of tileManagers) tileManager.terrain = null;
    transform.screenPointToMercatorCoordinate = (asked) =>
      transform.screenPointToMercatorCoordinateAtZ(asked);

    const { x, y } = map.project(lngLat);
    return map.queryRenderedFeatures(new maplibregl.Point(x, y), { layers });
  } finally {
    transform.screenPointToMercatorCoordinate = screenPointToMercator;
    internals.terrain = terrain;
    for (const tileManager of tileManagers) tileManager.terrain = terrain;
    transform._helper._elevation = elevation;
    transform._calcMatrices();
  }
};

/**
 * The features drawn at a clicked pixel, topmost first. On terrain
 * extruded areas are asked for separately.
 */
export const queryClickFeatures = (
  map: MaplibreMap,
  point: Point
): MapGeoJSONFeature[] => {
  const hits = queryDrawnFeatures(map, point);
  if (!map.getTerrain()) return hits;

  const order = map.getLayersOrder();
  const extrusions = order.filter((id) => map.getLayer(id)?.type === EXTRUSION);
  if (extrusions.length === 0) return hits;

  const rank = new Map(order.map((id, index) => [id, index]));
  const rankOf = (hit: MapGeoJSONFeature) => rank.get(hit.layer.id) ?? -1;
  // the sort is stable, so each query's own order holds within a layer
  return [
    ...hits.filter((hit) => hit.layer.type !== EXTRUSION),
    ...queryExtrusionsOnFlatGround(map, point, extrusions),
  ].sort((a, b) => rankOf(b) - rankOf(a));
};

/** How far beside a line a click still takes it, in screen pixels, nearest first. */
const LINE_REACH_PX = [2, 4, 6, 8];

/**
 * The nearest line beside a clicked pixel, for clicks that hit nothing. On a
 * tilted map a distant line, its wide invisible click line included, is only
 * a few pixels high on screen.
 */
export const queryNearbyLines = (
  map: MaplibreMap,
  { x, y }: Point,
  accepts: (hit: MapGeoJSONFeature) => boolean
): MapGeoJSONFeature[] => {
  const layers = map
    .getLayersOrder()
    .filter((id) => map.getLayer(id)?.type === "line");
  for (const reach of LINE_REACH_PX) {
    const hits = map
      .queryRenderedFeatures(
        [
          new maplibregl.Point(x - reach, y - reach),
          new maplibregl.Point(x + reach, y + reach),
        ],
        { layers }
      )
      .filter(accepts);
    if (hits.length > 0) return hits;
  }
  return [];
};
