import { MercatorCoordinate } from "maplibre-gl";
import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { createMercatorTerrainProjector } from "./mercator-terrain-projector";

describe("tile-local Mercator projector", () => {
  it("matches direct MapLibre projection including latitude-dependent elevation scale", () => {
    const origin = MercatorCoordinate.fromLngLat([7.1, 51.2], 100);
    const project = createMercatorTerrainProjector(origin);
    const scale = origin.meterInMercatorCoordinateUnits();
    for (const longitude of [7, 7.2])
      for (const latitude of [51, 51.4])
        for (const height of [-50, 200, 600]) {
          const expected = MercatorCoordinate.fromLngLat(
            [longitude, latitude],
            height
          );
          const actual = project(longitude, latitude, height, new Vector3());
          expect(actual.x).toBeCloseTo((expected.x - origin.x) / scale, 8);
          expect(actual.y).toBeCloseTo((expected.z - origin.z) / scale, 8);
          expect(actual.z).toBeCloseTo((expected.y - origin.y) / scale, 8);
        }
  });

  it("gives the same positions as the former MapLibre-based projector", () => {
    const origin = MercatorCoordinate.fromLngLat([7.2015735, 51.2565591], 0);
    const scale = origin.meterInMercatorCoordinateUnits();
    const project = createMercatorTerrainProjector({
      x: origin.x,
      y: origin.y,
      z: origin.z,
    });
    for (const longitude of [7.19, 7.2015735, 7.21])
      for (const latitude of [51.25, 51.2565591, 51.26])
        for (const height of [0, 332.8]) {
          const row = MercatorCoordinate.fromLngLat([0, latitude], 1);
          const actual = project(longitude, latitude, height, new Vector3());
          expect(actual.x).toBe(
            (MercatorCoordinate.fromLngLat([longitude, 0], 0).x - origin.x) /
              scale
          );
          expect(actual.y).toBe(height * (row.z / scale) - origin.z / scale);
          expect(actual.z).toBe((row.y - origin.y) / scale);
        }
  });

  it("computes the trigonometric row terms only once per raster row", () => {
    const project = createMercatorTerrainProjector(
      MercatorCoordinate.fromLngLat([7, 51], 0)
    );
    const tangent = vi.spyOn(Math, "tan");
    try {
      for (let y = 0; y < 10; y++)
        for (let x = 0; x < 10; x++) {
          project(7 + x / 100, 51 + y / 100, x + y, new Vector3());
        }
      expect(tangent).toHaveBeenCalledTimes(10);
    } finally {
      tangent.mockRestore();
    }
  });
});
