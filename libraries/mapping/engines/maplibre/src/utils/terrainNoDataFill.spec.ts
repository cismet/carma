import { RasterDEMTileSource } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

import {
  fillTerrainNoData,
  installTerrainNoDataFill,
  type TerrariumDem,
} from "./terrainNoDataFill";

const encode = (heights: number[]): TerrariumDem => {
  const bytes = new Uint8Array(heights.length * 4);
  heights.forEach((height, index) => {
    const value = height + 32768;
    bytes.set(
      [
        Math.floor(value / 256),
        Math.floor(value) % 256,
        Math.round((value % 1) * 256),
        255,
      ],
      index * 4
    );
  });
  return {
    data: new Uint32Array(bytes.buffer),
    min: Math.min(...heights),
    max: Math.max(...heights),
  };
};

const decode = ({ data }: TerrariumDem): number[] => {
  const bytes = new Uint8Array(data.buffer);
  return Array.from(
    data,
    (_, index) =>
      bytes[index * 4] * 256 +
      bytes[index * 4 + 1] +
      bytes[index * 4 + 2] / 256 -
      32768
  );
};

const sourceClassWith = (dem: TerrariumDem, encoding: string) => {
  class Source {
    encoding = encoding;
    async loadTile(tile: { dem?: TerrariumDem }) {
      tile.dem = dem;
    }
  }
  return Source;
};

describe("terrain no-data fill", () => {
  it("puts missing heights and their blends at 0 m and keeps the ground", () => {
    const dem = encode([-9999, 197.5, -4200.25, -293, 0]);

    expect(fillTerrainNoData(dem)).toBe(true);

    expect(decode(dem)).toEqual([0, 197.5, 0, -293, 0]);
    expect(dem.min).toBe(-293);
    expect(dem.max).toBe(197.5);
  });

  it("handles a tile without any ground", () => {
    const dem = encode([-9999, -9999]);
    fillTerrainNoData(dem);
    expect([dem.min, dem.max]).toEqual([0, 0]);
  });

  it("leaves a complete tile alone", () => {
    const dem = encode([12, 197.5]);
    const before = Array.from(dem.data);
    expect(fillTerrainNoData(dem)).toBe(false);
    expect(Array.from(dem.data)).toEqual(before);
  });

  it("cleans loaded terrarium tiles only, and is installed once", async () => {
    for (const [encoding, expected] of [
      ["terrarium", 0],
      ["mapbox", -9999],
    ] as const) {
      const Source = sourceClassWith(encode([-9999]), encoding);
      const original = vi.spyOn(Source.prototype, "loadTile");
      const sourceClass = Source as unknown as typeof RasterDEMTileSource;
      installTerrainNoDataFill(sourceClass);
      installTerrainNoDataFill(sourceClass);
      const tile: { dem?: TerrariumDem } = {};
      await new Source().loadTile(tile);
      expect(original).toHaveBeenCalledTimes(1);
      expect(tile.dem?.min).toBe(expected);
    }
  });

  it("finds the MapLibre method it wraps", () => {
    expect(typeof RasterDEMTileSource.prototype.loadTile).toBe("function");
  });
});
