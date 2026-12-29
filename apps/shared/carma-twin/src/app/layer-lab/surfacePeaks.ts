/**
 * LAYER LAB (throwaway): the highest point inside an area, from the NRW
 * surface model (DOM1: buildings, trees, everything standing) and the ground
 * model (DGM1), both terrarium tiles on terrain.cismet.de. The glass tab's
 * surface heights put each body's lid there plus an offset (Thorsten 17.12.).
 *
 * Every pixel whose centre lies inside the area counts: scanline over the
 * area's rings in the tile zoom's pixel grid, holes left out by even-odd.
 * Big areas read coarser tiles, so a zone across a district needs a handful
 * of tiles, not hundreds.
 */
import {
  NRW_DGM1_DHHN2016_TERRARIUM_TERRAIN,
  NRW_DOM1_DHHN2016_TERRARIUM_TERRAIN,
} from "@carma-commons/resources";

type LngLatPair = [number, number];

/** where a peak was found: pixel centre, its ground and surface height */
export type PeakSpot = {
  lng: number;
  lat: number;
  /** DGM1 ground, metres above sea level (NaN where the ground model has none) */
  ground: number;
  /** DOM1 surface, metres above sea level */
  surface: number;
};

export type SurfacePeak = {
  /** tallest thing above the ground inside the area, metres */
  above: number;
  /** highest surface point inside the area, metres above sea level */
  top: number;
  /** the tallest thing (decides the lid in "follow") */
  aboveSpot: PeakSpot | null;
  /** the highest surface point (decides the lid in "flat") */
  topSpot: PeakSpot;
};

const TILE_PX = 512;
// decoded tiles kept, both models together (1 MB each)
const MAX_TILES = 96;

type Model = "dom" | "dgm";
const URLS: Record<Model, string> = {
  dom: NRW_DOM1_DHHN2016_TERRARIUM_TERRAIN.url,
  dgm: NRW_DGM1_DHHN2016_TERRARIUM_TERRAIN.url,
};

type Tile = { size: number; heights: Float32Array } | null;

// shared by every glass box: a remounted box finds the tiles still there
const tiles = new Map<string, Tile>();
const loading = new Map<string, Promise<void>>();

const tileKey = (model: Model, z: number, x: number, y: number) =>
  `${model}/${z}/${x}/${y}`;

const decode = async (blob: Blob): Promise<Tile> => {
  // no colour management: the channels are numbers, not colours
  const bitmap = await createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const heights = new Float32Array(canvas.width * canvas.height);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768;
  }
  return { size: canvas.width, heights };
};

const loadTile = (model: Model, z: number, x: number, y: number) => {
  const key = tileKey(model, z, x, y);
  const running = loading.get(key);
  if (running) return running;
  const url = URLS[model]
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y));
  const promise = fetch(url)
    .then((response) => (response.ok ? response.blob().then(decode) : null))
    .catch((error: unknown) => {
      console.warn("[LAYER LAB surface] tile failed", key, error);
      return null;
    })
    .then((tile) => {
      tiles.set(key, tile);
      loading.delete(key);
      while (tiles.size > MAX_TILES) {
        const oldest = tiles.keys().next().value;
        if (oldest === undefined) break;
        tiles.delete(oldest);
      }
    });
  loading.set(key, promise);
  return promise;
};

// finer tiles for small areas (tree crowns), coarser for whole districts
const zoomFor = (spanM: number) =>
  spanM < 400 ? 16 : spanM < 2500 ? 15 : spanM < 8000 ? 14 : 13;
// tiles one area may read per model: far below MAX_TILES / 2, or one big
// area would evict its own tiles and reload them forever
const MAX_AREA_TILES = 16;
const MIN_ZOOM = 5;

const toPixel = (lng: number, lat: number, world: number): [number, number] => [
  ((lng + 180) / 360) * world,
  ((1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2) * world,
];

export const createSurfacePeaks = () => {
  // undefined: not computed yet; null: no surface data under the area
  const peaks = new Map<string, SurfacePeak | null>();

  return {
    /**
     * Peak of an area, `undefined` while its tiles are still loading (their
     * loads start here). `key` names the area; a known key answers at once.
     */
    peakOf(key: string, polygons: LngLatPair[][][]): SurfacePeak | null | undefined {
      if (peaks.has(key)) return peaks.get(key);
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const polygon of polygons) {
        for (const ring of polygon) {
          for (const [lng, lat] of ring) {
            if (lng < minLng) minLng = lng;
            if (lng > maxLng) maxLng = lng;
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
          }
        }
      }
      if (!Number.isFinite(minLng)) return null;
      const spanM = Math.max(
        (maxLng - minLng) * 111320 * Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180),
        (maxLat - minLat) * 110540
      );
      let z = zoomFor(spanM);
      let world = 0;
      let x0 = 0;
      let y0 = 0;
      let x1 = 0;
      let y1 = 0;
      for (;;) {
        world = TILE_PX * 2 ** z;
        [x0, y0] = toPixel(minLng, maxLat, world);
        [x1, y1] = toPixel(maxLng, minLat, world);
        const count =
          (Math.floor(x1 / TILE_PX) - Math.floor(x0 / TILE_PX) + 1) *
          (Math.floor(y1 / TILE_PX) - Math.floor(y0 / TILE_PX) + 1);
        if (count <= MAX_AREA_TILES || z <= MIN_ZOOM) break;
        z--;
      }

      let missing = false;
      for (let tx = Math.floor(x0 / TILE_PX); tx <= Math.floor(x1 / TILE_PX); tx++) {
        for (let ty = Math.floor(y0 / TILE_PX); ty <= Math.floor(y1 / TILE_PX); ty++) {
          for (const model of ["dom", "dgm"] as const) {
            const key = tileKey(model, z, tx, ty);
            if (tiles.has(key)) {
              // recently used: moves to the end, last to be evicted
              const tile = tiles.get(key) ?? null;
              tiles.delete(key);
              tiles.set(key, tile);
            } else {
              missing = true;
              void loadTile(model, z, tx, ty);
            }
          }
        }
      }
      if (missing) return undefined;

      let above = -Infinity;
      let top = -Infinity;
      let aboveSpot: PeakSpot | null = null;
      let topSpot: PeakSpot | null = null;
      const spot = (column: number, row: number, ground: number, surface: number): PeakSpot => {
        const x = (column + 0.5) / world;
        const y = (row + 0.5) / world;
        return {
          lng: x * 360 - 180,
          lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
          ground,
          surface,
        };
      };
      const sample = (column: number, row: number) => {
        const tx = Math.floor(column / TILE_PX);
        const ty = Math.floor(row / TILE_PX);
        const dom = tiles.get(tileKey("dom", z, tx, ty));
        if (!dom) return;
        const scale = dom.size / TILE_PX;
        const index =
          Math.floor((row - ty * TILE_PX) * scale) * dom.size +
          Math.floor((column - tx * TILE_PX) * scale);
        const surface = dom.heights[index];
        if (!(surface > -1000)) return;
        const dgm = tiles.get(tileKey("dgm", z, tx, ty));
        const ground = dgm && dgm.size === dom.size ? dgm.heights[index] : NaN;
        if (surface > top) {
          top = surface;
          topSpot = spot(column, row, ground, surface);
        }
        if (!(ground > -1000)) return;
        const rise = surface - ground;
        if (rise > above) {
          above = rise;
          aboveSpot = spot(column, row, ground, surface);
        }
      };

      const rings = polygons.flat().map((ring) => ring.map(([lng, lat]) => toPixel(lng, lat, world)));
      const crossings: number[] = [];
      for (let row = Math.ceil(y0 - 0.5); row <= Math.floor(y1 - 0.5); row++) {
        const centre = row + 0.5;
        crossings.length = 0;
        for (const ring of rings) {
          for (let i = 0; i < ring.length; i++) {
            const [px, py] = ring[i];
            const [qx, qy] = ring[(i + 1) % ring.length];
            if (py <= centre !== qy <= centre) {
              crossings.push(px + ((centre - py) / (qy - py)) * (qx - px));
            }
          }
        }
        crossings.sort((a, b) => a - b);
        for (let k = 0; k + 1 < crossings.length; k += 2) {
          const from = Math.ceil(crossings[k] - 0.5);
          const to = Math.floor(crossings[k + 1] - 0.5);
          for (let column = from; column <= to; column++) sample(column, row);
        }
      }
      // an area smaller than one pixel: the pixel under its first point
      if (top === -Infinity && rings[0]?.[0]) {
        sample(Math.floor(rings[0][0][0]), Math.floor(rings[0][0][1]));
      }
      const peak: SurfacePeak | null = topSpot
        ? {
            above: Math.max(0, above === -Infinity ? 0 : above),
            top,
            aboveSpot,
            topSpot,
          }
        : null;
      peaks.set(key, peak);
      return peak;
    },
    /** resolves once every tile load started so far has ended */
    settled(): Promise<void> {
      return Promise.all([...loading.values()]).then(() => undefined);
    },
  };
};
