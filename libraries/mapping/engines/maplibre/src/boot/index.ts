/**
 * The boot map: a bare MapLibre map with only the background, shown while the
 * app's own bundle still loads, so the user sees a map within a few hundred
 * milliseconds instead of after the whole app has started.
 *
 * - The app's entry calls `startBootMap` before it imports the app. The map
 *   sits in a fixed element at the start of `<body>`, so the app's DOM paints
 *   over it; the app map's canvas stays transparent where it has not drawn
 *   yet, so the boot map shows through until the app map has its own tiles.
 * - `LibreMap` calls `handOverBootMap` with its map. Once that map has loaded
 *   the same background sources, the boot map is removed. The tile urls are
 *   the same, so the app map takes them from the http cache.
 * - `LibreMap` writes a hint per route (`writeBootMapHint`): the background
 *   style it built and, for pages opened without a view in the url, the view
 *   it started with. The next start reads it, so the boot map shows the
 *   background the user chose, not only the built-in default.
 * - A heavy vector style can name a light variant for the boot map
 *   (`metadata.carmaConf.bootStyle`); the hint then holds that style's url.
 *   The boot map shows it until the app map has drawn the full style (its
 *   first idle), then the app map fades in over it.
 * - When the page already shows a picture of this very view (`first-paint.ts`),
 *   that picture takes the boot map's place (`coverWithPicture`): it is there
 *   earlier and shows everything, 3D included. The app map fades in over it
 *   once it looks the same.
 *
 * This module may import nothing but `maplibre-gl`, the small modules of this
 * folder and the tileset runtime loaders (which hold only dynamic imports):
 * the entry loads it before the app and every static import here is on the
 * path to the first map.
 */
import maplibregl from "maplibre-gl";
import type { SourceSpecification, StyleSpecification } from "maplibre-gl";

import { routeOfHash } from "./first-paint";
import {
  createSteadyCheck,
  frameDifference,
  sampleFrame,
  type FrameSample,
} from "./frame-compare";

export { getFirstPaint } from "./first-paint";
export { keepLastFrame, type KeepLastFrameOptions } from "./last-frame";
export {
  keepUiShell,
  releaseUiShell,
  type KeepUiShellOptions,
  type ReleaseUiShellOptions,
} from "./ui-shell";

/**
 * Starts loading the tileset runtimes during boot, for an entry that knows the
 * map opens in 3D; the app's layer managers then find them loaded.
 */
export { preloadTilesRuntimes } from "../lib/runtime/integrations/tiles-runtime-loaders";

/** camera in MapLibre's convention (512px tiles) */
export interface BootMapView {
  center: [number, number];
  zoom: number;
  bearing?: number;
  pitch?: number;
}

export interface BootMapHint {
  /** the background style, or the url of a light variant of it */
  style: StyleSpecification | string;
  canvasColor?: string;
  /** the view the app started with when the url carried none */
  defaultView?: BootMapView;
}

interface StoredHint extends BootMapHint {
  v: number;
}

export interface StartBootMapOptions {
  /** app-scoped localStorage key; the route is appended */
  hintKey: string;
  /** used when no hint is stored for the route yet (first visit) */
  fallback?: {
    routes: string[];
    hint: BootMapHint & { defaultView: BootMapView };
  };
  /** routes that never get a boot map, e.g. a projector output */
  skipRoutes?: string[];
  /** the first frame with tiles is on screen */
  onFirstTile?: () => void;
  /** remove the boot map after this long even without a hand-over */
  maxLifetimeMs?: number;
}

const HINT_VERSION = 1;
const MAX_HINT_CHARS = 250_000;
const BOOT_CONTAINER_ID = "carma-boot-map";

interface BootState {
  /** null while a picture stands in for the boot map */
  map: maplibregl.Map | null;
  container: HTMLElement;
  /** `tilesOf` each source of the boot map's style, once it has loaded */
  sourceTiles: Set<string>;
  /**
   * the boot map shows a light variant of the app's style (given by url):
   * the app map has more to draw than the sources the two share
   */
  light: boolean;
  timeout: number;
  released: boolean;
  /** undoes what the hand-over set up on the app map */
  onRelease?: () => void;
}

let boot: BootState | null = null;
const pendingHints = new Map<string, Partial<StoredHint>>();
/** whether the page was opened without a view in the url, see `writeBootMapHint` */
let startedWithoutHashView: boolean | undefined;
/** the hash the page was opened with, before the app writes the view into it */
let startHash: string | undefined;

/** the hash the page was opened with, when it named no view */
export const startHashWithoutView = (): string | undefined =>
  startedWithoutHashView ? startHash : undefined;

/** the route of a hash router url: `#/gesundheit?lat=..` is `/gesundheit` */
export const bootMapRoute = routeOfHash;

const storageKey = (hintKey: string, route: string) => `${hintKey}:${route}`;

const hashParams = (): URLSearchParams =>
  new URLSearchParams(window.location.hash.split("?")[1] ?? "");

/** the view in the url, with the same aliases and zoom convention as LibreMap */
const readHashView = (): BootMapView | null => {
  const params = hashParams();
  const lat = parseFloat(params.get("lat") ?? "");
  const lng = parseFloat(params.get("lng") ?? "");
  const zoom = parseFloat(params.get("zoom") ?? "");
  if (![lat, lng, zoom].every(Number.isFinite)) return null;
  const angle = (alias: string, name: string) => {
    const value = parseFloat(params.get(alias) ?? params.get(name) ?? "");
    return Number.isFinite(value) ? value : 0;
  };
  return {
    center: [lng, lat],
    // the url keeps the 256px tile zoom of the leaflet days
    zoom: zoom - 1,
    bearing: angle("b", "bearing"),
    pitch: angle("p", "pitch"),
  };
};

const isHttpUrl = (url: unknown) =>
  typeof url === "string" && /^https?:\/\//.test(url);

/** a hint is only usable if the boot map can fetch everything without the app's protocols */
const isBootable = (style: StyleSpecification | string): boolean => {
  if (typeof style === "string") return isHttpUrl(style);
  if (
    style.sprite !== undefined &&
    typeof style.sprite === "string" &&
    !isHttpUrl(style.sprite)
  )
    return false;
  if (style.glyphs !== undefined && !isHttpUrl(style.glyphs)) return false;
  return Object.values(style.sources).every((source: SourceSpecification) => {
    if ("tiles" in source && source.tiles) return source.tiles.every(isHttpUrl);
    if ("url" in source && source.url) return isHttpUrl(source.url);
    return source.type === "geojson" ? false : true;
  });
};

const readHint = (hintKey: string, route: string): StoredHint | null => {
  try {
    const raw = window.localStorage.getItem(storageKey(hintKey, route));
    if (!raw) return null;
    const hint = JSON.parse(raw) as StoredHint;
    return hint.v === HINT_VERSION && hint.style ? hint : null;
  } catch {
    return null;
  }
};

/**
 * Store what the boot map of the current route should show next time. The
 * default view is only kept from a start without a view in the url: that is
 * the view a plain link opens, and a shared link's view must not replace it.
 */
export const writeBootMapHint = (
  hintKey: string,
  hint: Partial<BootMapHint>
): void => {
  try {
    const route = bootMapRoute();
    const key = storageKey(hintKey, route);
    const previous = pendingHints.get(key) ?? readHint(hintKey, route);
    const { defaultView, ...rest } = hint;
    const next: Partial<StoredHint> = {
      ...previous,
      ...rest,
      v: HINT_VERSION,
      ...(defaultView && startedWithoutHashView ? { defaultView } : {}),
    };
    if (!next.style) {
      // the view arrives before the style when the map is created first
      pendingHints.set(key, next);
      return;
    }
    pendingHints.delete(key);
    if (!isBootable(next.style)) {
      window.localStorage.removeItem(key);
      return;
    }
    const raw = JSON.stringify(next);
    if (raw.length > MAX_HINT_CHARS) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, raw);
  } catch {
    // storage full or blocked: the next start simply has no boot map
  }
};

/**
 * The part of a composed style that makes up the base map: the source-less
 * layers (a background color) and the layers drawn from the sources that the
 * bottom layer of the stack owns. Returns undefined when the bottom layer owns
 * no source.
 */
export const extractBaseMapStyle = (
  style: StyleSpecification,
  baseSourceIds: string[]
): StyleSpecification | undefined => {
  const ids = new Set(baseSourceIds.filter((id) => id in style.sources));
  if (ids.size === 0) return undefined;
  const sources: StyleSpecification["sources"] = {};
  for (const id of ids) sources[id] = style.sources[id];
  const layers = style.layers.filter((layer) =>
    "source" in layer ? ids.has(layer.source) : layer.type === "background"
  );
  // sprite and glyphs are requests the boot map only needs for symbols
  const symbols = layers.some((layer) => layer.type === "symbol");
  return {
    version: 8,
    ...(symbols && style.glyphs ? { glyphs: style.glyphs } : {}),
    ...(symbols && style.sprite ? { sprite: style.sprite } : {}),
    sources,
    layers,
  };
};

/** what identifies a source across the two maps: the app map renames sources */
const tilesOf = (source: SourceSpecification): string | undefined => {
  if ("tiles" in source && source.tiles?.length) return source.tiles.join("|");
  if ("url" in source && source.url) return source.url;
  return undefined;
};

/**
 * The boot map shows its tiles at once: a fade is drawn frame by frame, and
 * the app's start that follows blocks those frames, which would leave the
 * tiles half transparent until the app has started.
 */
const withoutRasterFade = (style: StyleSpecification): StyleSpecification => ({
  ...style,
  layers: style.layers.map((layer) =>
    layer.type === "raster"
      ? { ...layer, paint: { ...layer.paint, "raster-fade-duration": 0 } }
      : layer
  ),
});

let settled = false;
const settleListeners: (() => void)[] = [];
const settle = () => {
  if (settled) return;
  settled = true;
  for (const listener of settleListeners.splice(0)) listener();
};

/**
 * Resolves once the boot map has drawn every tile of its view (its first
 * idle), after `maxWaitMs` at the latest, and at once when there is no boot
 * map. The entry starts the app only then: evaluating the app's bundle blocks
 * the main thread for several hundred milliseconds, and tiles that arrive
 * meanwhile cannot be drawn.
 */
export const whenBootMapSettled = (maxWaitMs: number): Promise<void> =>
  new Promise((resolve) => {
    if (settled || !boot) {
      resolve();
      return;
    }
    const timeout = window.setTimeout(() => {
      performance.mark("carma:boot-map:settle-timeout");
      settle();
    }, maxWaitMs);
    settleListeners.push(() => {
      window.clearTimeout(timeout);
      resolve();
    });
  });

export const releaseBootMap = (): void => {
  settle();
  if (!boot || boot.released) return;
  boot.released = true;
  window.clearTimeout(boot.timeout);
  const { map, container, onRelease, light } = boot;
  boot = null;
  onRelease?.();
  performance.mark("carma:boot-map:released");
  const remove = () => {
    map?.remove();
    container.remove();
  };
  // once the app map's frame that covers it is on screen (or has faded in)
  if (!map) window.setTimeout(remove, PICTURE_FADE_MS + 50);
  else if (light) window.setTimeout(remove, LIGHT_FADE_MS + 50);
  else requestAnimationFrame(remove);
};

/**
 * Show the boot map for the current route. Returns false when there is
 * nothing to show (route skipped, no hint and no fallback, no WebGL).
 */
export const startBootMap = (options: StartBootMapOptions): boolean => {
  const hashView = readHashView();
  startedWithoutHashView = hashView === null;
  startHash = window.location.hash;
  const route = bootMapRoute();
  if (boot || options.skipRoutes?.includes(route)) return false;

  const fallback = options.fallback?.routes.includes(route)
    ? options.fallback.hint
    : undefined;
  const hint = readHint(options.hintKey, route) ?? fallback;
  if (!hint || !isBootable(hint.style)) return false;
  const view = hashView ?? hint.defaultView ?? fallback?.defaultView;
  if (!view) return false;

  const container = document.createElement("div");
  container.id = BOOT_CONTAINER_ID;
  container.setAttribute("aria-hidden", "true");
  Object.assign(container.style, {
    position: "fixed",
    inset: "0",
    zIndex: "0",
    pointerEvents: "none",
    backgroundColor: hint.canvasColor ?? "",
  });
  document.body.prepend(container);

  let map: maplibregl.Map;
  try {
    map = new maplibregl.Map({
      container,
      style:
        typeof hint.style === "string"
          ? hint.style
          : withoutRasterFade(hint.style),
      center: view.center,
      zoom: view.zoom,
      bearing: view.bearing ?? 0,
      pitch: view.pitch ?? 0,
      interactive: false,
      attributionControl: false,
    });
  } catch (error) {
    console.debug("[BOOT MAP] not shown:", error);
    container.remove();
    return false;
  }

  performance.mark("carma:boot-map:constructed");
  const onData = (e: maplibregl.MapDataEvent) => {
    if (e.dataType !== "source" || !("tile" in e) || !e.tile) return;
    map.off("data", onData);
    map.once("render", () => {
      performance.mark("carma:boot-map:first-tile");
      options.onFirstTile?.();
    });
  };
  map.on("data", onData);
  // a missing tile or style resource is the app map's business to report
  map.on("error", () => undefined);
  map.once("idle", () => {
    performance.mark("carma:boot-map:first-idle");
    settle();
  });

  // read from the loaded style, which also covers a style given by url
  const sourceTiles = new Set<string>();
  map.once("style.load", () => {
    for (const source of Object.values(map.getStyle().sources)) {
      const tiles = tilesOf(source);
      if (tiles) sourceTiles.add(tiles);
    }
  });

  boot = {
    map,
    container,
    sourceTiles,
    light: typeof hint.style === "string",
    released: false,
    timeout: window.setTimeout(releaseBootMap, options.maxLifetimeMs ?? 20000),
  };
  return true;
};

/**
 * Let a picture of the start view (`first-paint.ts`) stand in for the boot
 * map: nothing is drawn twice and the app can start right away.
 */
export const coverWithPicture = (container: HTMLElement): void => {
  startedWithoutHashView = readHashView() === null;
  startHash = window.location.hash;
  boot = {
    map: null,
    container,
    sourceTiles: new Set(),
    light: false,
    released: false,
    timeout: window.setTimeout(releaseBootMap, PICTURE_MAX_LIFETIME_MS),
  };
  settle();
};

/** the boot map is still on screen */
export const isBootMapActive = (): boolean => boot !== null;

/** MapLibre's default `raster-fade-duration`, plus a frame */
const RASTER_FADE_MS = 350;
/** the app map fading in over a light boot map */
const LIGHT_FADE_MS = 400;
/** the app map fading in over the picture, which looks nearly the same */
const PICTURE_FADE_MS = 200;
/** a picture never stays longer, also over a map that fails to load */
const PICTURE_MAX_LIFETIME_MS = 15_000;
/** how often the app map is compared with the picture while it loads */
const COMPARE_INTERVAL_MS = 120;
/** share of pixels that may differ for the two to count as the same */
const SAME_VIEW = 0.01;
/** a loaded map that has not changed for this long shows its final view */
const COMPLETE_AFTER_MS = 1500;
/** camera change from which the picture no longer shows the map's view */
const MOVED_PIXELS = 3;
const MOVED_DEGREES = 0.5;

/** Hidden, but still taking the pointer: the map can be moved before it shows. */
const hideCanvas = (canvas: HTMLCanvasElement) => {
  canvas.style.opacity = "0";
};

const fadeInCanvas = (canvas: HTMLCanvasElement, durationMs: number) => {
  requestAnimationFrame(() => {
    canvas.style.transition = `opacity ${durationMs}ms ease-out`;
    canvas.style.opacity = "1";
    window.setTimeout(() => {
      canvas.style.transition = "";
      canvas.style.opacity = "";
    }, durationMs + 50);
  });
};

/**
 * Let `appMap` take over from the picture: as soon as it shows the same, once
 * it is complete although it does not (the content has changed since), and at
 * once when it is moved away from the pictured view.
 */
const handOverPicture = (state: BootState, appMap: maplibregl.Map): void => {
  const canvas = appMap.getCanvas();
  const image = state.container.querySelector("canvas");
  let pictured: FrameSample | null = image && sampleFrame(image);
  let comparedAt = 0;
  let completeTimer: number | undefined;
  const steady = createSteadyCheck(COMPLETE_AFTER_MS);
  const startCenter = appMap.getCenter();
  const startBearing = appMap.getBearing();
  const startPitch = appMap.getPitch();
  hideCanvas(canvas);

  const releaseWhenLoaded = () => {
    if (appMap.loaded()) releaseBootMap();
    else
      completeTimer = window.setTimeout(releaseWhenLoaded, COMPLETE_AFTER_MS);
  };
  const onRender = () => {
    // a map that has gone quiet; one with moving vehicles never does
    window.clearTimeout(completeTimer);
    completeTimer = window.setTimeout(releaseWhenLoaded, COMPLETE_AFTER_MS);
    const now = performance.now();
    if (!pictured || now - comparedAt < COMPARE_INTERVAL_MS) return;
    comparedAt = now;
    const current = sampleFrame(canvas, state.container.style.backgroundColor);
    if (!current) {
      pictured = null;
      return;
    }
    if (frameDifference(pictured, current) < SAME_VIEW) {
      performance.mark("carma:last-frame:matched");
      releaseBootMap();
    } else if (steady.isSteady(current, now) && appMap.loaded()) {
      performance.mark("carma:last-frame:replaced");
      releaseBootMap();
    }
  };
  const onMove = (e: { originalEvent?: unknown }) => {
    const moved = appMap
      .project(startCenter)
      .dist(appMap.project(appMap.getCenter()));
    if (
      e.originalEvent ||
      moved > MOVED_PIXELS ||
      Math.abs(appMap.getBearing() - startBearing) > MOVED_DEGREES ||
      Math.abs(appMap.getPitch() - startPitch) > MOVED_DEGREES
    )
      releaseBootMap();
  };
  state.onRelease = () => {
    appMap.off("render", onRender);
    appMap.off("move", onMove);
    appMap.off("remove", releaseBootMap);
    window.clearTimeout(completeTimer);
    fadeInCanvas(canvas, PICTURE_FADE_MS);
  };
  appMap.on("render", onRender);
  appMap.on("move", onMove);
  appMap.on("remove", releaseBootMap);
};

/**
 * Let `appMap` take over from the boot map. Its canvas stays hidden until
 * then, since the app's first frames show the bare background color before
 * the tiles come in. It takes over once it has loaded every base map source
 * the two share and the tiles have faded in; at its first idle when they
 * share none (another base map was chosen meanwhile) or when the boot map
 * shows a light variant of the app's style, fading in over it; and at once
 * when the user moves the map, since the boot map would show the old view
 * underneath.
 */
export const handOverBootMap = (appMap: maplibregl.Map): void => {
  if (!boot) return;
  if (!boot.map) {
    handOverPicture(boot, appMap);
    return;
  }
  const { sourceTiles } = boot;
  const canvas = appMap.getCanvas();
  hideCanvas(canvas);
  let fadeTimer: number | undefined;

  // matched by tile url: the app map namespaces the source ids of a style
  // (`stadtplan_vector::smarttiles_de`), the boot map keeps them as they are.
  // `getStyle` serializes the whole style, so not on every frame.
  let sharedIds: string[] | undefined;
  const onStyleData = () => (sharedIds = undefined);
  const sharedLoaded = () => {
    // a boot style given by url may still be loading
    if (sourceTiles.size === 0) return false;
    sharedIds ??= Object.entries(appMap.getStyle().sources)
      .filter(([, source]) => sourceTiles.has(tilesOf(source) ?? ""))
      .map(([id]) => id);
    return (
      sharedIds.length > 0 && sharedIds.every((id) => appMap.isSourceLoaded(id))
    );
  };

  const { light } = boot;
  boot.onRelease = () => {
    appMap.off("render", onRender);
    appMap.off("styledata", onStyleData);
    appMap.off("idle", releaseBootMap);
    appMap.off("movestart", onMoveStart);
    appMap.off("remove", releaseBootMap);
    window.clearTimeout(fadeTimer);
    if (!light) {
      canvas.style.opacity = "";
      return;
    }
    // the full style differs from the light one: fade instead of a jump
    fadeInCanvas(canvas, LIGHT_FADE_MS);
  };
  const onRender = () => {
    if (!boot) return;
    if (fadeTimer === undefined && appMap.isStyleLoaded() && sharedLoaded()) {
      performance.mark("carma:boot-map:handover-start");
      fadeTimer = window.setTimeout(releaseBootMap, RASTER_FADE_MS);
    }
  };
  const onMoveStart = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) releaseBootMap();
  };
  // a light boot map stays until the app map has drawn everything: right
  // after the shared sources it would still lack what the light style leaves out
  if (!light) {
    appMap.on("render", onRender);
    appMap.on("styledata", onStyleData);
  }
  appMap.on("idle", releaseBootMap);
  appMap.on("movestart", onMoveStart);
  appMap.on("remove", releaseBootMap);
};
