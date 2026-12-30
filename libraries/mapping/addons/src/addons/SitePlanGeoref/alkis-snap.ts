import type { Map as MaplibreMap } from "maplibre-gl";
import type { Geometry, Position } from "geojson";
import type { Point } from "./crop-rect";

const SOURCE_ID = "__site_plan_alkis__";
/** at the same distance the first one wins */
const SNAP_LAYERS = [
  { id: "__site_plan_alkis_parcels__", sourceLayer: "landparcel" },
  { id: "__site_plan_alkis_buildings__", sourceLayer: "building" },
];
/** below it a tile has more than 1 MB, and the corners lie too close together */
const MIN_ZOOM = 16;
/** on the screen */
export const SNAP_RADIUS_PX = 12;

const cornersOfGeometry = (geometry: Geometry): Position[] => {
  switch (geometry.type) {
    case "Polygon":
      return geometry.coordinates.flat();
    case "MultiPolygon":
      return geometry.coordinates.flat(2);
    default:
      return [];
  }
};

/** the corner closest to `at` on the screen, the first of equally close ones */
export const nearestCorner = (
  geometries: Geometry[],
  at: Point,
  project: (corner: [number, number]) => Point,
  radius: number
): [number, number] | null => {
  let nearest: [number, number] | null = null;
  let smallest = Infinity;
  for (const [lng, lat] of geometries.flatMap(cornersOfGeometry)) {
    const { x, y } = project([lng, lat]);
    const distance = Math.hypot(x - at.x, y - at.y);
    if (distance <= radius && distance < smallest) {
      nearest = [lng, lat];
      smallest = distance;
    }
  }
  return nearest;
};

export type AlkisSnap = {
  /** the parcel or building corner near a spot on the screen, if there is one */
  cornerAt: (at: Point) => [number, number] | null;
  remove: () => void;
};

/**
 * Keeps the ALKIS corners around the view at hand until `remove` is called. The
 * parcel map on display can be a raster, so they come from a source of their
 * own, with layers that draw nothing but can be queried. Its tiles are built
 * without clipping: every corner in them is a real one.
 */
export const startAlkisSnap = (map: MaplibreMap): AlkisSnap => {
  const attach = () => {
    try {
      if (!map.getSource(SOURCE_ID)) {
        map.addSource(SOURCE_ID, {
          type: "vector",
          tiles: ["https://tiles.cismet.de/alkis/{z}/{x}/{y}.pbf"],
          minzoom: 9,
          maxzoom: 17,
          bounds: [7.014074, 51.165718, 7.313428, 51.318097],
        });
      }
      for (const { id, sourceLayer } of SNAP_LAYERS) {
        if (!map.getLayer(id)) {
          // at the bottom, to not be the topmost hit of anyone else's query
          map.addLayer(
            {
              id,
              type: "fill",
              source: SOURCE_ID,
              "source-layer": sourceLayer,
              minzoom: MIN_ZOOM,
              paint: { "fill-opacity": 0 },
            },
            map.getLayersOrder()[0]
          );
        }
      }
    } catch {
      // the style is still loading; the next styledata comes back here
    }
  };

  attach();
  // the app replaces the style, and these layers with it
  map.on("styledata", attach);

  return {
    cornerAt: (at) => {
      const geometries = SNAP_LAYERS.filter(({ id }) =>
        map.getLayer(id)
      ).flatMap(({ id }) =>
        map
          .queryRenderedFeatures(
            [
              [at.x - SNAP_RADIUS_PX, at.y - SNAP_RADIUS_PX],
              [at.x + SNAP_RADIUS_PX, at.y + SNAP_RADIUS_PX],
            ],
            { layers: [id] }
          )
          .map(({ geometry }) => geometry)
      );
      return nearestCorner(
        geometries,
        at,
        (corner) => map.project(corner),
        SNAP_RADIUS_PX
      );
    },
    remove: () => {
      map.off("styledata", attach);
      if (!map.getStyle()) {
        return;
      }
      SNAP_LAYERS.forEach(({ id }) => {
        if (map.getLayer(id)) {
          map.removeLayer(id);
        }
      });
      if (map.getSource(SOURCE_ID)) {
        map.removeSource(SOURCE_ID);
      }
    },
  };
};
