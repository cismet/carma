import type { Page } from "@playwright/test";

import { softwareTimeout } from "./chrome-project";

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
  getLayersOrder(): string[];
  getLayer(id: string): { type: string; implementation?: unknown } | undefined;
};

/**
 * A runtime attached to a shared three.js scene layer (a MapLibre custom
 * layer of `@carma-mapping/engines/maplibre`). 3D tileset runtimes carry the
 * loading methods; other runtimes (local terrain) do not.
 */
type SceneRuntimeHandle = {
  id: string;
  getRequestDemand?(): number;
  isMainViewReady?(): boolean;
  isBaseViewReady?(): boolean;
  hasRenderableContent?(): boolean;
  getEcefFrame?(): SceneObjectHandle | null;
};

type SceneObjectHandle = {
  traverse(callback: (object: { isMesh?: boolean }) => void): void;
};

type SceneLayerHandle = { getRuntimes?(): readonly SceneRuntimeHandle[] };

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
export async function waitForMapIdle(
  page: Page,
  timeout = softwareTimeout(60_000)
) {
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

export type TilesetState = {
  /** Id of the MapLibre custom layer that draws the tileset. */
  layerId: string;
  /** Id of the tileset runtime inside that layer. */
  id: string;
  /** Tiles the runtime still wants to download or parse. */
  requestDemand: number;
  mainViewReady: boolean;
  baseViewReady: boolean;
  renderable: boolean;
  /** three.js meshes currently in the tileset's scene group. */
  meshes: number;
};

/**
 * The 3D tilesets on the map, read from the shared three.js scene layers.
 * MapLibre leaves custom layers out of `getStyle()`, so `getMapState` does not
 * list them; this walks `getLayersOrder()` instead.
 */
export async function getTilesetState(page: Page): Promise<TilesetState[]> {
  return page.evaluate(() => {
    const map = (window as unknown as WindowWithMap).__carmaMap;
    if (!map) throw new Error("window.__carmaMap is not set");
    const result: TilesetState[] = [];
    for (const layerId of map.getLayersOrder()) {
      const layer = map.getLayer(layerId);
      const impl = layer?.implementation as SceneLayerHandle | undefined;
      if (layer?.type !== "custom" || typeof impl?.getRuntimes !== "function")
        continue;
      for (const runtime of impl.getRuntimes()) {
        if (typeof runtime.getRequestDemand !== "function") continue;
        let meshes = 0;
        runtime.getEcefFrame?.()?.traverse((object) => {
          if (object.isMesh) meshes += 1;
        });
        result.push({
          layerId,
          id: runtime.id,
          requestDemand: runtime.getRequestDemand(),
          mainViewReady: runtime.isMainViewReady?.() === true,
          baseViewReady: runtime.isBaseViewReady?.() === true,
          renderable: runtime.hasRenderableContent?.() === true,
          meshes,
        });
      }
    }
    return result;
  });
}

/**
 * Waits until the map has at least `minTilesets` 3D tilesets, none of them
 * wants more tiles, each has drawn its main view, and the map does not move,
 * all of that without a break for `stableMs`. The app map's own `idle` does
 * not cover the tilesets: they load through three.js, outside MapLibre's
 * sources.
 */
export async function waitForTilesetsSettled(
  page: Page,
  {
    timeout = 60_000,
    minTilesets = 1,
    stableMs = 1_000,
  }: { timeout?: number; minTilesets?: number; stableMs?: number } = {}
) {
  try {
    await waitForTilesetsSettledInPage(page, {
      timeout,
      minTilesets,
      stableMs,
    });
  } catch (error) {
    // Say what was still open, not just that the time ran out.
    const tilesets = await getTilesetState(page).catch(() => "unreadable");
    const moving = await page
      .evaluate(() =>
        (window as unknown as WindowWithMap).__carmaMap?.isMoving()
      )
      .catch(() => "unreadable");
    throw new Error(
      `3D tilesets did not settle: ${String(error)}\nmap moving: ${String(
        moving
      )}\ntilesets: ${JSON.stringify(tilesets, null, 2)}`
    );
  }
}

async function waitForTilesetsSettledInPage(
  page: Page,
  {
    timeout,
    minTilesets,
    stableMs,
  }: { timeout: number; minTilesets: number; stableMs: number }
) {
  await page.waitForFunction(
    ({ minTilesets, stableMs }) => {
      const host = window as unknown as WindowWithMap & {
        __e2eTilesetsSettledSince?: number;
      };
      const map = host.__carmaMap;
      let count = 0;
      let settled = !!map && !map.isMoving();
      if (map && settled) {
        for (const layerId of map.getLayersOrder()) {
          const layer = map.getLayer(layerId);
          const impl = layer?.implementation as SceneLayerHandle | undefined;
          if (
            layer?.type !== "custom" ||
            typeof impl?.getRuntimes !== "function"
          )
            continue;
          for (const runtime of impl.getRuntimes()) {
            if (typeof runtime.getRequestDemand !== "function") continue;
            count += 1;
            if (
              runtime.getRequestDemand() !== 0 ||
              runtime.isMainViewReady?.() !== true
            )
              settled = false;
          }
        }
      }
      settled = settled && count >= minTilesets;
      const now = performance.now();
      if (!settled) {
        host.__e2eTilesetsSettledSince = undefined;
        return false;
      }
      host.__e2eTilesetsSettledSince ??= now;
      return now - host.__e2eTilesetsSettledSince >= stableMs;
    },
    { minTilesets, stableMs },
    { timeout, polling: 250 }
  );
}
