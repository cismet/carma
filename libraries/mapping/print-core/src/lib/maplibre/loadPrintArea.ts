// Make sure the whole print rectangle is loaded before the live map is read.
//
// Prints that embed the loaded features (querySourceFeatures / inline geojson)
// only see the tiles of the current viewport. When the user zooms in after the
// rectangle was placed, the rectangle reaches past the screen and every object
// outside the screen silently goes missing from the print. This helper glides
// the map onto the rectangle (the same fit as after dragging it), waits until
// its tiles are loaded and then runs the collector. The map stays there.

import type { Map as MapLibreMap } from "maplibre-gl";

import type { Bbox } from "./inlineVectorPrint";
import { fitMapToRect } from "./previewRect";

/** Upper bound for waiting on the tiles of the print area. */
const DEFAULT_IDLE_TIMEOUT_MS = 10000;

/** Resolve on the map's next "idle" (all tiles loaded), or after the timeout. */
const waitForIdle = (map: MapLibreMap, timeoutMs: number): Promise<void> =>
  new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      map.off("idle", done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    map.on("idle", done);
    // "idle" only fires after a render; make sure one happens.
    map.triggerRepaint();
  });

const bboxInView = (map: MapLibreMap, bbox: Bbox): boolean => {
  const view = map.getBounds();
  return (
    view.contains([bbox[0], bbox[1]]) &&
    view.contains([bbox[2], bbox[1]]) &&
    view.contains([bbox[0], bbox[3]]) &&
    view.contains([bbox[2], bbox[3]])
  );
};

/**
 * Run `collect` while every tile inside `bbox` [west, south, east, north] is
 * loaded. If the bbox is already on screen the map does not move; otherwise it
 * glides onto the print rectangle (fitMapToRect) and stays there.
 */
export const withPrintAreaLoaded = async <T>(
  map: MapLibreMap,
  bbox: Bbox,
  collect: () => T,
  timeoutMs = DEFAULT_IDLE_TIMEOUT_MS
): Promise<T> => {
  const inView = bboxInView(map, bbox);
  if (inView && map.loaded()) return collect();

  if (!inView) {
    fitMapToRect(
      map,
      {
        minLng: bbox[0],
        minLat: bbox[1],
        maxLng: bbox[2],
        maxLat: bbox[3],
      },
      true
    );
  }
  await waitForIdle(map, timeoutMs);
  return collect();
};
