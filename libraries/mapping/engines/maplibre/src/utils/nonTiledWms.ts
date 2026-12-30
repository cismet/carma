import {
  getWebMercatorFromWgs84Deg,
  WEB_MERCATOR_MAX_LATITUDE_DEG,
} from "@carma-geo/proj";
import type { Degrees } from "@carma-units";
/**
 * Non-tiled (single image) WMS support for MapLibre.
 *
 * Leaflet renders layers flagged `carmaconf://nonTiled` (layerType `wms-nt` /
 * `wmts-nt`) through `L.NonTiledLayer.WMS`: one GetMap request covering the
 * whole viewport instead of a 256px tile grid. Services that place labels or
 * symbols per image need that, otherwise labels get clipped and duplicated at
 * tile borders.
 *
 * MapLibre has no non-tiled raster source, so the equivalent is an `image`
 * source whose url and coordinates are re-computed whenever the view settles.
 * The request parameters travel on the style layer's metadata, which keeps both
 * the merged (setStyle) and the imperative (addSource/addLayer) paths working
 * with the same runtime updater.
 */

import type {
  ImageSource,
  ImageSourceSpecification,
  LngLatBounds,
  Map as MaplibreMap,
} from "maplibre-gl";

/** Metadata key carrying the GetMap parameters on the raster style layer. */
export const NON_TILED_METADATA_KEY = "carma:non-tiled-wms";

/** 1x1 transparent PNG, used until the first viewport-sized image is loaded. */
const PLACEHOLDER_IMAGE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

/** Degenerate quad near null island; replaced on the first update. */
const PLACEHOLDER_COORDINATES: [
  [number, number],
  [number, number],
  [number, number],
  [number, number]
] = [
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];

/** Extra viewport border (css px) requested on each side, so a small pan is
 *  already covered by the current image. Matches the Leaflet layer's buffer. */
const DEFAULT_BUFFER_PX = 64;

/** Upper bound for the requested image edge length, to keep GetMap sane on
 *  large screens and high device pixel ratios. */
const DEFAULT_MAX_SIZE_PX = 2048;

export interface NonTiledWmsRequest {
  url: string;
  layers: string;
  styles?: string;
  version?: string;
  format?: string;
  transparent?: boolean;
  isWmts?: boolean;
  bufferPx?: number;
  maxSizePx?: number;
}

const querySeparator = (url: string): string =>
  url.endsWith("?") ? "" : url.includes("?") ? "&" : "?";

const lngToMercatorX = (lng: number): number =>
  getWebMercatorFromWgs84Deg(lng as Degrees, 0 as Degrees)[0];

const latToMercatorY = (lat: number): number => {
  const clamped = Math.max(
    -WEB_MERCATOR_MAX_LATITUDE_DEG,
    Math.min(WEB_MERCATOR_MAX_LATITUDE_DEG, lat)
  );
  return getWebMercatorFromWgs84Deg(0 as Degrees, clamped as Degrees)[1];
};

export const buildNonTiledWmsUrl = (
  request: NonTiledWmsRequest,
  bbox: { west: number; south: number; east: number; north: number },
  width: number,
  height: number
): string => {
  const version = request.version || "1.1.1";
  const crsParam = version >= "1.3.0" ? "crs" : "srs";
  const minX = lngToMercatorX(bbox.west);
  const maxX = lngToMercatorX(bbox.east);
  const minY = latToMercatorY(bbox.south);
  const maxY = latToMercatorY(bbox.north);

  return `${request.url}${querySeparator(
    request.url
  )}service=WMS&version=${version}&request=GetMap&layers=${
    request.layers
  }&styles=${request.styles || ""}&format=${
    request.format || "image/png"
  }&transparent=${request.transparent ? "true" : "false"}${
    request.isWmts ? "&type=wmts-nt" : ""
  }&width=${width}&height=${height}&${crsParam}=EPSG:3857&bbox=${minX},${minY},${maxX},${maxY}`;
};

export const createNonTiledImageSource = (): ImageSourceSpecification => ({
  type: "image",
  url: PLACEHOLDER_IMAGE,
  coordinates: PLACEHOLDER_COORDINATES.map((c) => [...c]) as [
    [number, number],
    [number, number],
    [number, number],
    [number, number]
  ],
});

export const createNonTiledMetadata = (
  request: NonTiledWmsRequest
): Record<string, unknown> => ({ [NON_TILED_METADATA_KEY]: request });

type LngLatBox = { west: number; south: number; east: number; north: number };

/** The GetMap parameters a style layer carries, if it is a non-tiled one. */
export const readNonTiledRequest = (layer: {
  metadata?: unknown;
}): NonTiledWmsRequest | undefined =>
  (layer.metadata as Record<string, unknown> | undefined)?.[
    NON_TILED_METADATA_KEY
  ] as NonTiledWmsRequest | undefined;

/** One image over the box, about `widthPx` wide, with its four corners. */
export const nonTiledImageFor = (
  request: NonTiledWmsRequest,
  bbox: LngLatBox,
  widthPx: number
): Pick<ImageSourceSpecification, "url" | "coordinates"> => {
  const maxSize = request.maxSizePx ?? DEFAULT_MAX_SIZE_PX;
  // Keep the pixel aspect of the request equal to the mercator aspect of the
  // box, otherwise a rotated or pitched view would stretch the image.
  const spanX = lngToMercatorX(bbox.east) - lngToMercatorX(bbox.west);
  const spanY = latToMercatorY(bbox.north) - latToMercatorY(bbox.south);
  const aspect = spanY / spanX;
  let width = Math.min(maxSize, Math.max(1, Math.round(widthPx)));
  let height = Math.max(1, Math.round(width * aspect));
  if (height > maxSize) {
    height = maxSize;
    width = Math.max(1, Math.round(height / aspect));
  }
  return {
    url: buildNonTiledWmsUrl(request, bbox, width, height),
    coordinates: [
      [bbox.west, bbox.north],
      [bbox.east, bbox.north],
      [bbox.east, bbox.south],
      [bbox.west, bbox.south],
    ],
  };
};

const bufferedBounds = (map: MaplibreMap, bufferPx: number): LngLatBox => {
  const bounds: LngLatBounds = map.getBounds();
  const canvas = map.getCanvas();
  const widthPx = Math.max(canvas.clientWidth || canvas.width, 1);
  const heightPx = Math.max(canvas.clientHeight || canvas.height, 1);

  const west = bounds.getWest();
  const east = bounds.getEast();
  const south = bounds.getSouth();
  const north = bounds.getNorth();

  const lngPad = ((east - west) * bufferPx) / widthPx;
  const latPad = ((north - south) * bufferPx) / heightPx;

  return {
    west: west - lngPad,
    east: east + lngPad,
    south: Math.max(-WEB_MERCATOR_MAX_LATITUDE_DEG, south - latPad),
    north: Math.min(WEB_MERCATOR_MAX_LATITUDE_DEG, north + latPad),
  };
};

export const updateNonTiledSources = (
  map: MaplibreMap,
  lastRequests: WeakMap<ImageSource, string>
): void => {
  let style: ReturnType<MaplibreMap["getStyle"]>;
  try {
    style = map.getStyle();
  } catch {
    return;
  }
  if (!style?.layers) {
    return;
  }

  for (const layer of style.layers) {
    const request = readNonTiledRequest(layer);
    if (!request) {
      continue;
    }
    const sourceId = (layer as { source?: string }).source;
    if (!sourceId) {
      continue;
    }
    const source = map.getSource(sourceId) as ImageSource | undefined;
    if (!source || source.type !== "image") {
      continue;
    }

    const bufferPx = request.bufferPx ?? DEFAULT_BUFFER_PX;
    const bbox = bufferedBounds(map, bufferPx);
    if (!(bbox.east > bbox.west) || !(bbox.north > bbox.south)) {
      continue;
    }

    const canvas = map.getCanvas();
    const { url, coordinates } = nonTiledImageFor(
      request,
      bbox,
      (canvas.clientWidth || canvas.width) + 2 * bufferPx
    );
    if (lastRequests.get(source) === url) {
      continue;
    }
    lastRequests.set(source, url);

    try {
      source.updateImage({ url, coordinates });
    } catch (error) {
      console.warn("[NON_TILED_WMS] updateImage failed", sourceId, error);
    }
  }
};

/**
 * Whether the style and everything it draws is loaded, single images left out:
 * one GetMap over the whole view takes seconds and is no reason to hold back
 * what is ready.
 */
export const isLoadedApartFromImages = (map: MaplibreMap): boolean =>
  Object.values(map.style?.tileManagers ?? {}).every(
    (tiles) => tiles.getSource().type === "image" || tiles.loaded()
  ) &&
  // a style still being parsed has no sources yet
  Boolean(map.getStyle());

export const attachNonTiledWmsUpdater = (map: MaplibreMap): (() => void) => {
  // By source object, not by id: a new style creates new image sources and those
  // need their image again. Any other `styledata` (a paint change, a light) keeps
  // the source, and asking again would abort an image that takes seconds.
  const lastRequests = new WeakMap<ImageSource, string>();
  const update = () => updateNonTiledSources(map, lastRequests);

  map.on("moveend", update);
  map.on("resize", update);
  map.on("styledata", update);
  update();

  return () => {
    map.off("moveend", update);
    map.off("resize", update);
    map.off("styledata", update);
  };
};
