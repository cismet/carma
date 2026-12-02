import type { Vector3 } from "three";
import {
  mercatorXFromLongitude,
  mercatorYFromLatitude,
  mercatorZFromAltitude,
  meterInMercatorUnits,
  type MercatorPoint,
} from "./mercator-math";

/** One projector per tile: Mercator x depends only on longitude, while y and
 * altitude scale depend only on latitude. Easting is a single division; the
 * trigonometric row terms are computed once per raster row. Tile-local caches
 * are released after geometry construction. Free of maplibre-gl, because the
 * terrain worker runs it.
 */
export const createMercatorTerrainProjector = (origin: MercatorPoint) => {
  const meterScale = meterInMercatorUnits(origin.y);
  const originHeight = origin.z / meterScale;
  const rows = new Map<
    number,
    Readonly<{ northing: number; heightScale: number }>
  >();
  // Native rasters arrive row-major; avoid hashing the same latitude per vertex.
  let lastLatitude: number | undefined;
  let lastRow: Readonly<{ northing: number; heightScale: number }> | undefined;
  return (
    longitude: number,
    latitude: number,
    height: number,
    target: Vector3
  ): Vector3 => {
    let row = latitude === lastLatitude ? lastRow : rows.get(latitude);
    if (!row) {
      row = {
        northing: (mercatorYFromLatitude(latitude) - origin.y) / meterScale,
        heightScale: mercatorZFromAltitude(1, latitude) / meterScale,
      };
      rows.set(latitude, row);
    }
    lastLatitude = latitude;
    lastRow = row;
    return target.set(
      (mercatorXFromLongitude(longitude) - origin.x) / meterScale,
      height * row.heightScale - originHeight,
      row.northing
    );
  };
};
