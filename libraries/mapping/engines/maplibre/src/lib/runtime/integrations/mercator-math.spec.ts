import { MercatorCoordinate } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import {
  altitudeFromMercatorZ,
  latitudeFromMercatorY,
  longitudeFromMercatorX,
  mercatorFromLngLat,
  mercatorZFromAltitude,
  meterInMercatorUnits,
} from "./mercator-math";

const LONGITUDES = [-179.5, -73.98, 0, 7.2015735, 13.4, 179.9];
const LATITUDES = [-84, -33.9, 0, 51.2565591, 60.17, 84];
const ALTITUDES = [-430, 0, 1, 332.8, 8848];

describe("dependency-free Mercator math", () => {
  it("projects exactly like MapLibre's MercatorCoordinate.fromLngLat", () => {
    for (const longitude of LONGITUDES)
      for (const latitude of LATITUDES)
        for (const altitude of ALTITUDES) {
          const expected = MercatorCoordinate.fromLngLat(
            [longitude, latitude],
            altitude
          );
          const actual = mercatorFromLngLat(longitude, latitude, altitude);
          expect(actual.x).toBe(expected.x);
          expect(actual.y).toBe(expected.y);
          expect(actual.z).toBe(expected.z);
          expect(mercatorZFromAltitude(altitude, latitude)).toBe(expected.z);
        }
  });

  it("inverts exactly like MercatorCoordinate.toLngLat and toAltitude", () => {
    for (const longitude of LONGITUDES)
      for (const latitude of LATITUDES)
        for (const altitude of ALTITUDES) {
          const coordinate = MercatorCoordinate.fromLngLat(
            [longitude, latitude],
            altitude
          );
          const lngLat = coordinate.toLngLat();
          expect(longitudeFromMercatorX(coordinate.x)).toBe(lngLat.lng);
          expect(latitudeFromMercatorY(coordinate.y)).toBe(lngLat.lat);
          expect(altitudeFromMercatorZ(coordinate.z, coordinate.y)).toBe(
            coordinate.toAltitude()
          );
        }
  });

  it("scales metres exactly like meterInMercatorCoordinateUnits", () => {
    for (const latitude of LATITUDES) {
      const coordinate = MercatorCoordinate.fromLngLat([7, latitude], 0);
      expect(meterInMercatorUnits(coordinate.y)).toBe(
        coordinate.meterInMercatorCoordinateUnits()
      );
    }
  });
});
