import type { Page } from "@playwright/test";

/**
 * The part of the MapLibre map API the helpers use. Typed structurally so the
 * e2e library does not depend on `maplibre-gl`. The map comes from
 * `window.__carmaMap`, which `LibreMap` sets in dev builds or with
 * `exposeMapToWindow`.
 */
type MapHandle = {
  isStyleLoaded(): boolean | void;
  areTilesLoaded(): boolean;
  isMoving(): boolean;
  once(type: "idle", listener: () => void): unknown;
  triggerRepaint(): void;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getPitch(): number;
  getBearing(): number;
  getStyle(): {
    layers?: Array<{
      id: string;
      type: string;
      source?: string;
      layout?: { visibility?: "visible" | "none" };
    }>;
    sources?: Record<string, unknown>;
  };
  queryRenderedFeatures(options?: { layers?: string[] }): unknown[];
};

type WindowWithMap = { __carmaMap?: MapHandle };

export type MapLayerState = {
  id: string;
  type: string;
  source: string | null;
  visibility: "visible" | "none";
};

export type MapState = {
  center: { lng: number; lat: number };
  zoom: number;
  pitch: number;
  bearing: number;
  layers: MapLayerState[];
  sources: string[];
};

/**
 * Container of the boot map, the bare map an app shows while its own bundle
 * still loads (`@carma-mapping/engines/maplibre/boot`).
 */
const BOOT_MAP_CONTAINER_ID = "carma-boot-map";

/**
 * Waits until `window.__carmaMap` exists, its style and tiles are loaded and
 * it does not move, then for one more `idle` event (a repaint is triggered so
 * it fires even when the map is already idle), then until the boot map is
 * gone.
 *
 * `__carmaMap` is the app's map, never the boot map. An app with a boot map
 * imports its bundle only after the boot map has drawn, so the page's load
 * event fires before the app exists; the timeout covers that start as well.
 * The app map takes over at its idle and can fade in over the boot map for
 * 400 ms; the boot map's container is removed when that is done.
 */
export async function waitForMapIdle(page: Page, timeout = 60_000) {
  await page.waitForFunction(
    () => {
      const map = (window as unknown as WindowWithMap).__carmaMap;
      return (
        !!map &&
        map.isStyleLoaded() === true &&
        map.areTilesLoaded() &&
        !map.isMoving()
      );
    },
    undefined,
    { timeout }
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = (window as unknown as WindowWithMap).__carmaMap;
        if (!map) throw new Error("window.__carmaMap is gone");
        map.once("idle", () => resolve());
        map.triggerRepaint();
      })
  );
  await page.waitForFunction(
    (id) => !document.getElementById(id),
    BOOT_MAP_CONTAINER_ID,
    { timeout }
  );
}

/** Camera, layer list (in drawing order) and source ids of the map. */
export async function getMapState(page: Page): Promise<MapState> {
  return page.evaluate(() => {
    const map = (window as unknown as WindowWithMap).__carmaMap;
    if (!map) throw new Error("window.__carmaMap is not set");
    const style = map.getStyle();
    const center = map.getCenter();
    return {
      center: { lng: center.lng, lat: center.lat },
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      layers: (style.layers ?? []).map((layer) => ({
        id: layer.id,
        type: layer.type,
        source: layer.source ?? null,
        visibility: layer.layout?.visibility ?? "visible",
      })),
      sources: Object.keys(style.sources ?? {}),
    };
  });
}

/**
 * Number of features MapLibre drew in the viewport, optionally only from the
 * given layers. Greater than zero means real data reached the screen.
 */
export async function countRenderedFeatures(
  page: Page,
  options: { layers?: string[] } = {}
): Promise<number> {
  return page.evaluate((layers) => {
    const map = (window as unknown as WindowWithMap).__carmaMap;
    if (!map) throw new Error("window.__carmaMap is not set");
    return (
      layers
        ? map.queryRenderedFeatures({ layers })
        : map.queryRenderedFeatures()
    ).length;
  }, options.layers);
}
