import maplibregl from "maplibre-gl";
import type { MapGeoJSONFeature, Map as MaplibreMap, Point } from "maplibre-gl";

const EXTRUSION = "fill-extrusion";

type TerrainHolder = { terrain: unknown };

/** The parts of MapLibre the flat query below reaches into. */
type MapInternals = {
  terrain: unknown;
  transform: {
    _helper: { _elevation: number };
    _calcMatrices: () => void;
    screenPointToMercatorCoordinate: (
      point: unknown,
      terrain?: unknown
    ) => unknown;
    screenPointToMercatorCoordinateAtZ: (point: unknown) => unknown;
  };
  style?: { tileManagers?: Record<string, TerrainHolder> };
};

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
  const hits = map.queryRenderedFeatures(point);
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
