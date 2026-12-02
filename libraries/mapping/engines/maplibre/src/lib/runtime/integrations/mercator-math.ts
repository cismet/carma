/** MapLibre's Web Mercator formulas (maplibre-gl 5.18 `mercator_coordinate.ts`)
 * without importing maplibre-gl, so the terrain worker bundle does not carry
 * the whole map library. Operation order matches MapLibre's, so results are
 * bit-identical to `MercatorCoordinate` (see the spec).
 */
const EARTH_RADIUS_METERS = 6371008.8;
const EARTH_CIRCUMFERENCE_METERS = 2 * Math.PI * EARTH_RADIUS_METERS;

/** Structurally compatible with MapLibre's `MercatorCoordinate`. */
export type MercatorPoint = Readonly<{ x: number; y: number; z: number }>;

const circumferenceAtLatitude = (latitude: number) =>
  EARTH_CIRCUMFERENCE_METERS * Math.cos((latitude * Math.PI) / 180);

export const mercatorXFromLongitude = (longitude: number) =>
  (180 + longitude) / 360;

export const mercatorYFromLatitude = (latitude: number) =>
  (180 -
    (180 / Math.PI) *
      Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360))) /
  360;

export const mercatorZFromAltitude = (altitude: number, latitude: number) =>
  altitude / circumferenceAtLatitude(latitude);

export const longitudeFromMercatorX = (x: number) => x * 360 - 180;

export const latitudeFromMercatorY = (y: number) => {
  const y2 = 180 - y * 360;
  return (360 / Math.PI) * Math.atan(Math.exp((y2 * Math.PI) / 180)) - 90;
};

export const altitudeFromMercatorZ = (z: number, y: number) =>
  z * circumferenceAtLatitude(latitudeFromMercatorY(y));

export const mercatorFromLngLat = (
  longitude: number,
  latitude: number,
  altitude = 0
): MercatorPoint => ({
  x: mercatorXFromLongitude(longitude),
  y: mercatorYFromLatitude(latitude),
  z: mercatorZFromAltitude(altitude, latitude),
});

/** Same as `MercatorCoordinate.meterInMercatorCoordinateUnits()` at `y`. */
export const meterInMercatorUnits = (y: number) =>
  (1 / EARTH_CIRCUMFERENCE_METERS) *
  (1 / Math.cos((latitudeFromMercatorY(y) * Math.PI) / 180));
