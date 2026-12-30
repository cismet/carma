/**
 * LAYER LAB (throwaway): top-down picture of the catalog layers for the lab
 * tab "Ebenenfarbe".
 *
 * A hidden north-up MapLibre map draws only the catalog layers (Wohnlagen)
 * over the ground from straight below the camera out to the far view (at
 * most MAX_REACH_M away). The mesh reads its colour there at its own map
 * position, so a building whose foot is below the screen edge still gets
 * the colour of the area it stands on. The engine side takes the picture
 * through `globalThis.__carmaLabFootprint` (shared-three-map-style-material).
 */
import { Map as MapLibreMapClass, MercatorCoordinate } from "maplibre-gl";
import type {
  LayerSpecification,
  Map as MaplibreMap,
  StyleSpecification,
} from "maplibre-gl";

import {
  createNonTiledImageSource,
  nonTiledImageFor,
  readNonTiledRequest,
} from "@carma-mapping/engines/maplibre";

import { selectionLayers, type PolygonSelection } from "./polygonSelection";

const PICTURE_CSS_PX = 2048;
const PICTURE_PIXEL_RATIO = 2;
/** how far a picture reaches unless told otherwise */
export const MAX_REACH_M = 2000;
const MIN_SIDE_M = 400;
// a foreground picture wider than this share of the whole view's one shows
// hardly more detail and is not worth its tiles
const FOREGROUND_MAX_SHARE = 0.6;
const PICTURE_LAYER_TYPES = new Set(["fill", "line", "raster"]);

// screen points (fractions of width, height) whose ground spans the view
const VIEW_SAMPLES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0.5, 1],
  [1, 1],
  [0, 0.5],
  [0.5, 0.5],
  [1, 0.5],
  [0, 0.25],
  [0.5, 0.25],
  [1, 0.25],
  [0, 0],
  [0.5, 0],
  [1, 0],
];

// the same for the foreground alone: the lower three quarters of the screen
const FOREGROUND_SAMPLES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0.5, 1],
  [1, 1],
  [0, 0.6],
  [0.5, 0.6],
  [1, 0.6],
  [0, 0.25],
  [0.5, 0.25],
  [1, 0.25],
];

type Box = { minX: number; minY: number; maxX: number; maxY: number };

type FootprintHost = {
  publish: (
    canvas: HTMLCanvasElement,
    extent: [number, number, number, number]
  ) => void;
  clear: () => void;
};

// the mesh's picture slot: catalog colours
const PICTURE_HOSTS = {
  footprint: "__carmaLabFootprint",
  // coarse picture out to the far view, read beyond the near picture
  footprintFar: "__carmaLabFootprintFar",
  // fine picture of the foreground, read by LoD2 buildings before the others
  footprintFront: "__carmaLabFootprintFront",
} as const;

// while the map moves, a new picture at most this often
const MOVING_REFRESH_MS = 500;

const pictureHost = (
  slot: keyof typeof PICTURE_HOSTS
): FootprintHost | undefined =>
  (globalThis as unknown as Record<string, FootprintHost | undefined>)[
    PICTURE_HOSTS[slot]
  ];

export const isCatalogPictureLayer = (layer: LayerSpecification): boolean => {
  if (layer.id.startsWith("carma-")) return false;
  if (!PICTURE_LAYER_TYPES.has(layer.type)) return false;
  const metadata = (layer as { metadata?: Record<string, unknown> }).metadata;
  return typeof metadata?.["carma-layer-id"] === "string";
};

export type FootprintPictureOptions = {
  /** false: the picture stays off the mesh's Einfärbung (default true) */
  publishToMesh?: boolean;
  /** every new picture with its mercator box [minX, minY, maxX, maxY] */
  onPicture?: (
    canvas: HTMLCanvasElement,
    extent: [number, number, number, number]
  ) => void;
  /** which style layers the picture draws; default catalog fill/line/raster */
  includeLayer?: (layer: LayerSpecification) => boolean;
  /**
   * layers the picture loads without showing them, so that showing them
   * later takes one new frame instead of a round of tile requests
   */
  prepareLayer?: (layer: LayerSpecification) => boolean;
  /** picture side in CSS pixels (default 2048) */
  sizeCssPx?: number;
  /** how far out from below the camera the picture reaches (default 2000 m) */
  maxReachM?: number;
  /**
   * true: only the ground in front of the viewer, so its dots are about as
   * small as the screen's. Left out where the whole view's picture is about
   * as fine (seen from far up). Another picture has to cover the rest.
   */
  foreground?: boolean;
  /**
   * The picture loads nothing while the view reaches no further than this;
   * another picture with this reach then covers all of it.
   */
  beyondReachM?: number;
  /**
   * true: the picture draws its layers even where the mesh has hidden them
   * (visibility none in the map); the layer bar removes switched-off layers
   * from the style, so only layers on the map get drawn
   */
  forceVisible?: boolean;
  /** a fixed style of its own instead of layers taken from the map */
  style?: StyleSpecification;
  /** which picture of the mesh it becomes (default the catalog colours) */
  slot?: keyof typeof PICTURE_HOSTS;
  /** device pixels per CSS pixel of the hidden map (default 2) */
  pixelRatio?: number;
  /** true: layers draw at any zoom (their own min/max zoom dropped) */
  ignoreZoomRange?: boolean;
  /**
   * the picture covers this many times the view's box (default 1), so a
   * small pan stays inside the picture and needs no new one
   */
  margin?: number;
  /** true: new pictures while the map moves, not only after it stopped */
  refreshWhileMoving?: boolean;
};

/** the layer as the picture draws it: at once, and unseen if only prepared */
const pictureLayer = (
  layer: LayerSpecification,
  shown: boolean
): LayerSpecification => {
  const paint = Object.fromEntries(
    Object.entries(layer.paint ?? {}).filter(
      ([key]) => !key.endsWith("-transition")
    )
  );
  if (layer.type === "raster") paint["raster-fade-duration"] = 0;
  if (!shown) paint[`${layer.type}-opacity`] = 0;
  return { ...layer, paint } as LayerSpecification;
};

export const buildPictureStyle = (
  map: MaplibreMap,
  includeLayer: (layer: LayerSpecification) => boolean,
  forceVisible: boolean,
  ignoreZoomRange = false,
  prepareLayer: (layer: LayerSpecification) => boolean = () => false
): StyleSpecification | null => {
  const style = map.getStyle();
  if (!style) return null;
  const included = style.layers.flatMap((layer) => {
    const shown = includeLayer(layer);
    return shown || prepareLayer(layer) ? [pictureLayer(layer, shown)] : [];
  });
  const visible = forceVisible
    ? included.map(
        (layer) =>
          ({
            ...layer,
            layout: { ...(layer.layout ?? {}), visibility: "visible" },
          } as LayerSpecification)
      )
    : included;
  const layers = ignoreZoomRange
    ? visible.map((layer) => {
        const rest = { ...layer } as LayerSpecification & {
          minzoom?: number;
          maxzoom?: number;
        };
        delete rest.minzoom;
        delete rest.maxzoom;
        return rest as LayerSpecification;
      })
    : visible;
  const sourceIds = new Set(
    layers.map((layer) => (layer as { source?: string }).source)
  );
  const sources = Object.fromEntries(
    Object.entries(style.sources).filter(([id]) => sourceIds.has(id))
  );
  // the map's own image covers the screen's ground, the picture needs its own
  for (const layer of layers) {
    if (!readNonTiledRequest(layer)) continue;
    const { source } = layer as { source?: string };
    if (source) sources[source] = createNonTiledImageSource();
  }
  return {
    version: 8,
    transition: { duration: 0, delay: 0 },
    sources,
    layers,
    ...(style.sprite ? { sprite: style.sprite } : {}),
    ...(style.glyphs ? { glyphs: style.glyphs } : {}),
  };
};

/** The style with one image over the box for each layer that has no tiles. */
export const withPictureImages = (
  style: StyleSpecification,
  box: Box,
  widthPx: number
): StyleSpecification => {
  const images: StyleSpecification["sources"] = {};
  const northWest = new MercatorCoordinate(box.minX, box.minY).toLngLat();
  const southEast = new MercatorCoordinate(box.maxX, box.maxY).toLngLat();
  const bounds = {
    west: northWest.lng,
    north: northWest.lat,
    east: southEast.lng,
    south: southEast.lat,
  };
  for (const layer of style.layers) {
    const request = readNonTiledRequest(layer);
    const { source } = layer as { source?: string };
    if (!request || !source) continue;
    images[source] = {
      type: "image",
      ...nonTiledImageFor(request, bounds, widthPx),
    };
  }
  return Object.keys(images).length
    ? { ...style, sources: { ...style.sources, ...images } }
    : style;
};

const squareBox = (xs: number[], ys: number[], minSide: number): Box => {
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const side = Math.max(maxX - minX, maxY - minY, minSide) * 1.15;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  return {
    minX: centerX - side / 2,
    minY: centerY - side / 2,
    maxX: centerX + side / 2,
    maxY: centerY + side / 2,
  };
};

/**
 * Square mercator box of the ground in front of the viewer: from the screen's
 * lower edge as far on as the viewer stands away from that edge.
 */
export const foregroundBox = (map: MaplibreMap): Box | null => {
  const canvas = map.getCanvas();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!(width > 0 && height > 0)) return null;
  const ground = (fx: number, fy: number) =>
    MercatorCoordinate.fromLngLat(map.unproject([fx * width, fy * height]));
  const start = ground(0.5, 1);
  const corner = ground(0, 1);
  const halfWidth = Math.hypot(corner.x - start.x, corner.y - start.y);
  // MapLibre's camera stands 1.5 screen heights off what it looks at
  const reach = (halfWidth * 3 * height) / width;
  if (!(reach > 0)) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [fx, fy] of FOREGROUND_SAMPLES) {
    const point = ground(fx, fy);
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance)) continue;
    const factor = distance > reach ? reach / distance : 1;
    xs.push(start.x + dx * factor);
    ys.push(start.y + dy * factor);
  }
  return squareBox(xs, ys, 0);
};

/** Square mercator box from below the camera out to the far view. */
const wantedBox = (map: MaplibreMap, maxReachM: number): Box | null => {
  // ground point straight below the camera
  const cameraLngLat = (
    map as unknown as {
      transform?: { getCameraLngLat?: () => { lng: number; lat: number } };
    }
  ).transform?.getCameraLngLat?.();
  if (!cameraLngLat) return null;
  const camera = MercatorCoordinate.fromLngLat(cameraLngLat);
  const metre = camera.meterInMercatorCoordinateUnits();
  const reach = maxReachM * metre;
  const canvas = map.getCanvas();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const xs = [camera.x];
  const ys = [camera.y];
  for (const [fx, fy] of VIEW_SAMPLES) {
    const ground = MercatorCoordinate.fromLngLat(
      map.unproject([fx * width, fy * height])
    );
    let dx = ground.x - camera.x;
    let dy = ground.y - camera.y;
    const distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance)) continue;
    if (distance > reach) {
      dx *= reach / distance;
      dy *= reach / distance;
    }
    xs.push(camera.x + dx);
    ys.push(camera.y + dy);
  }
  return squareBox(xs, ys, MIN_SIDE_M * metre);
};

const sideOf = (box: Box) => box.maxX - box.minX;

/** true: some ground in view lies further away than `reachM` */
export const viewReachesBeyond = (map: MaplibreMap, reachM: number) => {
  const near = wantedBox(map, reachM);
  const all = wantedBox(map, Number.POSITIVE_INFINITY);
  return !near || !all || sideOf(all) > sideOf(near) * 1.05;
};

const grow = (box: Box, factor: number): Box => {
  const half = (sideOf(box) * factor) / 2;
  const centerX = (box.minX + box.maxX) / 2;
  const centerY = (box.minY + box.maxY) / 2;
  return {
    minX: centerX - half,
    minY: centerY - half,
    maxX: centerX + half,
    maxY: centerY + half,
  };
};

const contains = (outer: Box, inner: Box) =>
  inner.minX >= outer.minX &&
  inner.maxX <= outer.maxX &&
  inner.minY >= outer.minY &&
  inner.maxY <= outer.maxY;

export const createFootprintPicture = (
  map: MaplibreMap,
  options: FootprintPictureOptions = {}
) => {
  const publishToMesh = options.publishToMesh !== false;
  const includeLayer = options.includeLayer ?? isCatalogPictureLayer;
  const pictureCssPx = options.sizeCssPx ?? PICTURE_CSS_PX;
  const maxReachM = options.maxReachM ?? MAX_REACH_M;
  const forceVisible = options.forceVisible === true;
  const pixelRatio = options.pixelRatio ?? PICTURE_PIXEL_RATIO;
  const margin = Math.max(1, options.margin ?? 1);
  const footprintHost = () => pictureHost(options.slot ?? "footprint");
  let active = false;
  let hidden: MapLibreMapClass | null = null;
  let container: HTMLDivElement | null = null;
  let box: Box | null = null;
  let styleKey = "";
  let rendering = false;
  let again = false;
  let timer = 0;

  const ensureHidden = (style: StyleSpecification): MapLibreMapClass => {
    if (hidden) return hidden;
    container = document.createElement("div");
    Object.assign(container.style, {
      position: "fixed",
      left: "-100000px",
      top: "0",
      width: `${pictureCssPx}px`,
      height: `${pictureCssPx}px`,
      pointerEvents: "none",
    });
    document.body.appendChild(container);
    hidden = new MapLibreMapClass({
      container,
      style,
      interactive: false,
      attributionControl: false,
      pixelRatio,
      fadeDuration: 0,
      canvasContextAttributes: {
        preserveDrawingBuffer: true,
        antialias: true,
      },
      center: map.getCenter(),
      zoom: map.getZoom(),
      bearing: 0,
      pitch: 0,
    });
    return hidden;
  };

  let selection: PolygonSelection = [];
  const refresh = () => {
    if (!active) return;
    if (rendering) {
      again = true;
      return;
    }
    const view = wantedBox(map, maxReachM);
    const wanted = options.foreground ? foregroundBox(map) : view;
    if (
      options.foreground &&
      wanted &&
      view &&
      sideOf(wanted) * margin > FOREGROUND_MAX_SHARE * sideOf(view)
    ) {
      box = null;
      if (publishToMesh) footprintHost()?.clear();
      return;
    }
    const style =
      options.style ??
      buildPictureStyle(
        map,
        includeLayer,
        forceVisible,
        options.ignoreZoomRange === true,
        options.prepareLayer
      );
    if (!wanted || !style) return;
    if (!options.style && selection.length) {
      style.layers.push(
        ...selectionLayers(style.layers.filter(includeLayer), selection)
      );
    }
    const key = JSON.stringify(style);
    if (
      options.beyondReachM !== undefined &&
      !viewReachesBeyond(map, options.beyondReachM)
    ) {
      // the last picture still lies where it belongs; only its colours can
      // be out of date
      if (box && key !== styleKey) {
        box = null;
        if (publishToMesh) footprintHost()?.clear();
      }
      return;
    }
    const fresh = !hidden;
    const styleChanged = key !== styleKey;
    if (
      !fresh &&
      !styleChanged &&
      box &&
      contains(box, wanted) &&
      sideOf(wanted) * margin >= 0.5 * sideOf(box)
    ) {
      return;
    }
    const target = grow(wanted, margin);
    const drawn = withPictureImages(style, target, pictureCssPx);
    const picture = ensureHidden(drawn);
    if (!fresh && (styleChanged || drawn !== style)) picture.setStyle(drawn);
    styleKey = key;
    const center = new MercatorCoordinate(
      (target.minX + target.maxX) / 2,
      (target.minY + target.maxY) / 2
    ).toLngLat();
    const zoom = Math.log2(pictureCssPx / (sideOf(target) * 512));
    picture.jumpTo({ center, zoom, bearing: 0, pitch: 0 });
    rendering = true;
    picture.once("idle", () => {
      rendering = false;
      if (!active || hidden !== picture) return;
      const bounds = picture.getBounds();
      const northWest = MercatorCoordinate.fromLngLat(bounds.getNorthWest());
      const southEast = MercatorCoordinate.fromLngLat(bounds.getSouthEast());
      box = {
        minX: northWest.x,
        minY: northWest.y,
        maxX: southEast.x,
        maxY: southEast.y,
      };
      const extent: [number, number, number, number] = [
        box.minX,
        box.minY,
        box.maxX,
        box.maxY,
      ];
      if (publishToMesh) footprintHost()?.publish(picture.getCanvas(), extent);
      options.onPicture?.(picture.getCanvas(), extent);
      console.log("[LAYER LAB footprint] picture", {
        slot: options.slot ?? "footprint",
        sideMetres: Math.round(
          sideOf(box) / northWest.meterInMercatorCoordinateUnits()
        ),
        zoom: Math.round(picture.getZoom() * 100) / 100,
        layers: picture.getStyle()?.layers.length ?? 0,
      });
      map.triggerRepaint();
      if (again) {
        again = false;
        refresh();
      }
    });
    picture.triggerRepaint();
  };

  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(refresh, 250);
  };
  map.on("moveend", schedule);
  map.on("styledata", schedule);
  let lastMovingRefresh = 0;
  const onMove = () => {
    const now = performance.now();
    if (now - lastMovingRefresh < MOVING_REFRESH_MS) return;
    lastMovingRefresh = now;
    refresh();
  };
  if (options.refreshWhileMoving) map.on("move", onMove);

  return {
    /** draws anew if the layers or the view ask for it */
    refresh,
    setSelection(next: PolygonSelection) {
      selection = next;
      refresh();
    },
    /** features of the picture's own copy of a source (loaded tiles only) */
    queryFeatures(source: string, sourceLayer: string) {
      try {
        return hidden?.querySourceFeatures(source, { sourceLayer }) ?? [];
      } catch {
        return [];
      }
    },
    setActive(next: boolean) {
      active = next;
      if (!next) return;
      // another tab's picture may sit on the mesh now: put this one back
      if (publishToMesh && hidden && box && !rendering) {
        footprintHost()?.publish(hidden.getCanvas(), [
          box.minX,
          box.minY,
          box.maxX,
          box.maxY,
        ]);
        map.triggerRepaint();
      }
      refresh();
    },
    dispose() {
      active = false;
      window.clearTimeout(timer);
      map.off("moveend", schedule);
      map.off("styledata", schedule);
      map.off("move", onMove);
      hidden?.remove();
      hidden = null;
      container?.remove();
      container = null;
      box = null;
      if (publishToMesh) footprintHost()?.clear();
    },
  };
};
