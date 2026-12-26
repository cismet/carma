import { RasterDEMTileSource } from "maplibre-gl";

/**
 * Terrarium tiles that reach past the surveyed area store -9999 m there, and
 * MapLibre takes that for ground: the center drops to -9999 m, the camera
 * follows it down, and the map stays blank even after moving back. Such pixels
 * become 0 m, the height MapLibre itself reports where no tile exists.
 *
 * Overview tiles blend the marker with real heights along the edge, so
 * everything below the threshold counts. It lies under the deepest open-cast
 * mines; terrain with sea floor depths would need another rule.
 */
const LOWEST_GROUND_METERS = -500;
const TERRARIUM_OFFSET_METERS = 32768;

/** The part of MapLibre's `DEMData` this file reads and writes. */
export type TerrariumDem = {
  /** One RGBA pixel per entry, with a border of one pixel. */
  data: Uint32Array;
  min: number;
  max: number;
};

/** Returns whether the tile held pixels without data. */
export const fillTerrainNoData = (dem: TerrariumDem): boolean => {
  if (dem.min >= LOWEST_GROUND_METERS) return false;
  const pixels = new Uint8Array(
    dem.data.buffer,
    dem.data.byteOffset,
    dem.data.byteLength
  );
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < pixels.length; i += 4) {
    let height =
      pixels[i] * 256 +
      pixels[i + 1] +
      pixels[i + 2] / 256 -
      TERRARIUM_OFFSET_METERS;
    if (height < LOWEST_GROUND_METERS) {
      pixels[i] = TERRARIUM_OFFSET_METERS / 256;
      pixels[i + 1] = 0;
      pixels[i + 2] = 0;
      height = 0;
    }
    if (height < min) min = height;
    if (height > max) max = height;
  }
  dem.min = min;
  dem.max = max;
  return true;
};

const installed = new WeakSet<object>();

/**
 * Cleans every terrarium tile right after it is decoded, before MapLibre
 * copies its edge to the neighbours, uploads it or asks it for a height.
 */
export const installTerrainNoDataFill = (
  sourceClass: Pick<
    typeof RasterDEMTileSource,
    "prototype"
  > = RasterDEMTileSource
): void => {
  const { prototype } = sourceClass;
  if (installed.has(prototype)) return;
  installed.add(prototype);
  const loadTile = prototype.loadTile;
  prototype.loadTile = async function (tile) {
    await loadTile.call(this, tile);
    if (this.encoding === "terrarium" && tile.dem) fillTerrainNoData(tile.dem);
  };
};
