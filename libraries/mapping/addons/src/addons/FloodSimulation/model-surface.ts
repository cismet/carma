import { MercatorCoordinate, type Map as MaplibreMap } from "maplibre-gl";

import {
  decodeQuantizedMeshResponse,
  type QuantizedMeshTile,
} from "./quantized-mesh";

/**
 * The water surface of a flood model run, as published for Cesium: a
 * quantized-mesh terrain whose wet places carry the absolute water level and
 * whose dry places are height 0 (the Hochwassergefahrenkarte Wuppertal,
 * `https://cesium-wupp-terrain.cismet.de/<scenario>/`).
 *
 * This module finds the tiles a view needs and turns them into one triangle
 * soup in the flood layer's scene frame. Each vertex carries its water level
 * and whether the model has water there; the layer's shader compares the
 * level with the DGM per fragment, so the shoreline is the finer of the two.
 */
export type FloodSurfaceSource = {
  /** base url of the terrain, the folder holding `layer.json` */
  url: string;
};

/** below this a vertex is dry: the model writes 0 there */
const DRY_BELOW = 0.5;

/** Most tiles one view loads; a view that needs more is loaded a level coarser. */
const MAX_TILES = 160;

/** how far beyond the viewport the tiles reach, per side, in viewport widths */
const MARGIN = 0.25;

/**
 * Geographic levels are one step coarser than web mercator zooms at the same
 * tile width near 51° north: a level-16 tile is about 190 m wide, like a z17
 * mercator tile.
 */
const LEVEL_BELOW_MAP_ZOOM = 1;

type Availability = { startX: number; startY: number; endX: number; endY: number }[];

type LayerJson = {
  tiles: string[];
  version?: string;
  scheme?: string;
  available?: Availability[];
  maxzoom?: number;
};

export type SurfaceLayer = {
  baseUrl: string;
  template: string;
  version: string;
  available: Availability[];
  maxLevel: number;
};

/** a tile of the geographic TMS scheme: 2^(level+1) columns, 2^level rows, row 0 in the south */
export type SurfaceTileKey = { level: number; x: number; y: number };

const withSlash = (url: string): string => (url.endsWith("/") ? url : `${url}/`);

const layerCache = new Map<string, Promise<SurfaceLayer>>();

export const loadSurfaceLayer = (source: FloodSurfaceSource): Promise<SurfaceLayer> => {
  const baseUrl = withSlash(source.url);
  const cached = layerCache.get(baseUrl);
  if (cached) return cached;

  const pending = fetch(`${baseUrl}layer.json`)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`[FLOOD] layer.json ${response.status}: ${baseUrl}`);
      }
      return response.json() as Promise<LayerJson>;
    })
    .then((json): SurfaceLayer => {
      if (json.scheme && json.scheme !== "tms") {
        throw new Error(`[FLOOD] unsupported tiling scheme ${json.scheme}: ${baseUrl}`);
      }
      const available = json.available ?? [];
      return {
        baseUrl,
        template: json.tiles[0] ?? "{z}/{x}/{y}.terrain?v={version}",
        version: json.version ?? "1.0.0",
        available,
        maxLevel: Math.max(0, (json.maxzoom ?? available.length - 1)),
      };
    })
    .catch((error: unknown) => {
      layerCache.delete(baseUrl);
      throw error;
    });

  layerCache.set(baseUrl, pending);
  return pending;
};

const isAvailable = (layer: SurfaceLayer, { level, x, y }: SurfaceTileKey): boolean =>
  (layer.available[level] ?? []).some(
    (range) =>
      x >= range.startX && x <= range.endX && y >= range.startY && y <= range.endY
  );

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** geographic bounds of the view, widened by the margin */
const viewBounds = (map: MaplibreMap) => {
  const bounds = map.getBounds();
  const west = bounds.getWest();
  const east = bounds.getEast();
  const south = bounds.getSouth();
  const north = bounds.getNorth();
  const marginLon = (east - west) * MARGIN;
  const marginLat = (north - south) * MARGIN;
  return {
    west: clamp(west - marginLon, -180, 180),
    east: clamp(east + marginLon, -180, 180),
    south: clamp(south - marginLat, -90, 90),
    north: clamp(north + marginLat, -90, 90),
  };
};

/**
 * The available tiles that cover the view, at the finest level that fits the
 * budget. Tiles the layer does not list are left out instead of requested and
 * answered with 404.
 */
export const surfaceTilesForView = (
  map: MaplibreMap,
  layer: SurfaceLayer
): SurfaceTileKey[] => {
  const { west, east, south, north } = viewBounds(map);
  let level = clamp(
    Math.round(map.getZoom()) - LEVEL_BELOW_MAP_ZOOM,
    0,
    layer.maxLevel
  );
  for (;;) {
    const size = 180 / 2 ** level;
    const x0 = Math.floor((west + 180) / size);
    const x1 = Math.floor((east + 180) / size);
    const y0 = Math.floor((south + 90) / size);
    const y1 = Math.floor((north + 90) / size);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (count <= MAX_TILES || level === 0) {
      const keys: SurfaceTileKey[] = [];
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const key = { level, x, y };
          if (isAvailable(layer, key)) keys.push(key);
        }
      }
      return keys;
    }
    level -= 1;
  }
};

export const surfaceTileId = ({ level, x, y }: SurfaceTileKey): string =>
  `${level}/${x}/${y}`;

const tileUrl = (layer: SurfaceLayer, { level, x, y }: SurfaceTileKey): string =>
  layer.baseUrl +
  layer.template
    .replaceAll("{z}", String(level))
    .replaceAll("{x}", String(x))
    .replaceAll("{y}", String(y))
    .replaceAll("{version}", layer.version);

/** decoded tiles by url; a view at street level holds a few dozen, each a few kB */
const MAX_CACHED_TILES = 400;
const tileCache = new Map<string, Promise<QuantizedMeshTile | null>>();

const evictOldest = (): void => {
  while (tileCache.size > MAX_CACHED_TILES) {
    const oldest = tileCache.keys().next().value;
    if (oldest === undefined) return;
    tileCache.delete(oldest);
  }
};

/** one tile, or null where the service has none; a network failure is not remembered */
export const loadSurfaceTile = (
  layer: SurfaceLayer,
  key: SurfaceTileKey
): Promise<QuantizedMeshTile | null> => {
  const url = tileUrl(layer, key);
  const cached = tileCache.get(url);
  if (cached) return cached;

  const pending = fetch(url, {
    headers: { Accept: "application/vnd.quantized-mesh,application/octet-stream;q=0.9" },
  })
    .then((response) => {
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`[FLOOD] surface tile ${response.status}: ${url}`);
      }
      return response.arrayBuffer().then(decodeQuantizedMeshResponse);
    })
    .catch((error: unknown) => {
      tileCache.delete(url);
      throw error;
    });

  tileCache.set(url, pending);
  evictOldest();
  return pending;
};

export type SurfaceSoup = {
  /** scene-local metres: x east, y 0 (the shader lifts it), z south; three per vertex */
  positions: Float32Array;
  /** water level in metres, one per vertex */
  surface: Float32Array;
  /** 1 where the model has water, 0 where a shoreline triangle reaches dry ground */
  wet: Float32Array;
  /** lowest and highest water level, for a host that wants to show them */
  minLevel: number;
  maxLevel: number;
};

/**
 * The wet part of the tiles as unindexed triangles in the layer's frame.
 *
 * A triangle with all corners dry is dropped. A shoreline triangle keeps its
 * dry corners, lifted to the mean level of its wet ones: the model's water
 * surface carries on flat to the edge of the triangle, the `wet` attribute
 * fades across it, and the shader puts the shore where the DGM rises above
 * the water or the wet share drops below half, whichever comes first.
 */
export const buildSurfaceSoup = (
  tiles: { key: SurfaceTileKey; tile: QuantizedMeshTile }[],
  origin: MercatorCoordinate,
  mercatorUnitsPerMeter: number
): SurfaceSoup => {
  let triangleCount = 0;
  for (const { tile } of tiles) {
    const { height, indices } = tile;
    for (let i = 0; i < indices.length; i += 3) {
      if (
        height[indices[i]] >= DRY_BELOW ||
        height[indices[i + 1]] >= DRY_BELOW ||
        height[indices[i + 2]] >= DRY_BELOW
      ) {
        triangleCount += 1;
      }
    }
  }

  const positions = new Float32Array(triangleCount * 9);
  const surface = new Float32Array(triangleCount * 3);
  const wet = new Float32Array(triangleCount * 3);
  let minLevel = Number.POSITIVE_INFINITY;
  let maxLevel = Number.NEGATIVE_INFINITY;
  let out = 0;

  for (const { key, tile } of tiles) {
    const size = 180 / 2 ** key.level;
    const west = key.x * size - 180;
    const south = key.y * size - 90;
    const { u, v, height, indices } = tile;

    // every vertex of the tile once into the scene frame
    const xs = new Float32Array(u.length);
    const zs = new Float32Array(u.length);
    for (let i = 0; i < u.length; i += 1) {
      const merc = MercatorCoordinate.fromLngLat(
        [west + u[i] * size, south + v[i] * size],
        0
      );
      xs[i] = (merc.x - origin.x) / mercatorUnitsPerMeter;
      zs[i] = (merc.y - origin.y) / mercatorUnitsPerMeter;
    }

    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i];
      const b = indices[i + 1];
      const c = indices[i + 2];
      const ha = height[a];
      const hb = height[b];
      const hc = height[c];
      const wa = ha >= DRY_BELOW;
      const wb = hb >= DRY_BELOW;
      const wc = hc >= DRY_BELOW;
      const wetCount = Number(wa) + Number(wb) + Number(wc);
      if (wetCount === 0) continue;
      const wetMean =
        ((wa ? ha : 0) + (wb ? hb : 0) + (wc ? hc : 0)) / wetCount;

      for (const [index, h, isWet] of [
        [a, ha, wa],
        [b, hb, wb],
        [c, hc, wc],
      ] as const) {
        const level = isWet ? h : wetMean;
        positions[out * 3] = xs[index];
        positions[out * 3 + 1] = 0;
        positions[out * 3 + 2] = zs[index];
        surface[out] = level;
        wet[out] = isWet ? 1 : 0;
        if (level < minLevel) minLevel = level;
        if (level > maxLevel) maxLevel = level;
        out += 1;
      }
    }
  }

  return {
    positions,
    surface,
    wet,
    minLevel: Number.isFinite(minLevel) ? minLevel : 0,
    maxLevel: Number.isFinite(maxLevel) ? maxLevel : 0,
  };
};
