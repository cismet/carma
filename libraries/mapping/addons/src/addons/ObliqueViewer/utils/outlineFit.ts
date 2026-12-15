import type { Map as MaplibreMap } from "maplibre-gl";
import type { Position } from "geojson";

import { Easing } from "@carma-commons/math";

import { whenMoveEnds } from "./obliqueCamera";
import { UI_GAP_PX, topControlsInsetPx } from "./previewFit";
import { paddingForPan, readPanOffset } from "./previewPan";

/**
 * After a step without the preview, the new image's outline is kept clear
 * of the controls over the map's top edge (the layer bar and, while it is
 * open, the ribbon under it). A step puts the camera where the photo was
 * taken, so the outline lands around the screen centre, and its far edge
 * can end up under the controls: a 2024 photo reaches about 1.7 times as
 * far up from the centre as a 2026 side camera's at the same zoom.
 *
 * The outline is slid down with a lens shift (see `previewPan.ts`): camera
 * and map centre stay, so the image the centre falls into stays selected.
 * Only an outline taller than the free space makes the map zoom out first.
 */

/** points per ring edge that are measured, so terrain between corners counts */
const SAMPLES_PER_EDGE = 8;

const FRAME_MS = 300;

/** how far up and down the ring reaches on the screen, CSS pixels */
const screenExtentOf = (
  map: MaplibreMap,
  ring: readonly Position[]
): { top: number; bottom: number } | null => {
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    for (let s = 0; s < SAMPLES_PER_EDGE; s++) {
      const t = s / SAMPLES_PER_EDGE;
      const { y } = map.project([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      if (!Number.isFinite(y)) return null;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return top <= bottom ? { top, bottom } : null;
};

const easeAndSettle = (
  map: MaplibreMap,
  options: Parameters<MaplibreMap["easeTo"]>[0]
): Promise<void> => {
  map.easeTo({
    ...options,
    duration: FRAME_MS,
    easing: Easing.QUADRATIC_IN_OUT,
    essential: true,
  });
  return whenMoveEnds(map, FRAME_MS);
};

/** slides (and if need be zooms) the map so `ring` clears the top controls */
export const keepOutlineClearOfControls = async (
  map: MaplibreMap,
  ring: readonly Position[]
): Promise<void> => {
  const freeTop = topControlsInsetPx(map) + UI_GAP_PX;
  const freeBottom = map.getCanvas().clientHeight - UI_GAP_PX;
  const freeHeight = freeBottom - freeTop;
  let extent = screenExtentOf(map, ring);
  if (!extent || extent.top >= freeTop || !(freeHeight > 0)) return;
  const outlineHeight = extent.bottom - extent.top;
  if (outlineHeight > freeHeight) {
    await easeAndSettle(map, {
      zoom: map.getZoom() - Math.log2(outlineHeight / freeHeight),
    });
    extent = screenExtentOf(map, ring);
    if (!extent || extent.top >= freeTop) return;
  }
  const pan = readPanOffset(map);
  await easeAndSettle(map, {
    padding: paddingForPan({ x: pan.x, y: pan.y + freeTop - extent.top }),
  });
};
