import type { Map as MaplibreMap } from "maplibre-gl";

import { PREVIEW_FRAME_PX, PREVIEW_IMAGE_BASE_SCALE_FACTOR } from "../config";
import { OBLIQUE_TOOLS_INTERACTION_ID } from "../oblique-layer-row";
import type { ObliqueDataset } from "../types";
import { clamp } from "./cameraMath";

/**
 * Room kept from the photo's edge to the controls and the map's edges, CSS
 * pixels: 23 clear of the frame drawn around it.
 */
export const UI_GAP_PX = 23 + PREVIEW_FRAME_PX;

/**
 * The ribbon's row of controls, the first child of its root as
 * `ObliquePanel` marks it. The settings part an expanded ribbon adds below
 * may cover the photo while it is open; the photo is not shrunk for it.
 */
const RIBBON_ROW_SELECTOR = '[data-test-id="oblique-viewer"] > :first-child';

type SensorSize = { widthPx: number; heightPx: number };

/** the photo's pixel size for a camera, when the flight knows it */
export const sensorSizeOf = (
  dataset: ObliqueDataset,
  cameraId: string
): SensorSize | null =>
  dataset.cameras?.[cameraId] ?? dataset.sensorSizes?.[cameraId] ?? null;

/**
 * How far the controls over the map's top edge reach down: the layer-bar
 * row and, while it is open, the ribbon under it. The row is found by the
 * id its readout button carries; its pill is that button's parent.
 */
/** the layer-bar row's pill and, while it is open, the ribbon's row under it */
export const topControlElements = (): Element[] => {
  const row = document.querySelector(
    `[id$="${OBLIQUE_TOOLS_INTERACTION_ID}"]`
  )?.parentElement;
  const ribbon = document.querySelector(RIBBON_ROW_SELECTOR);
  return [row, ribbon].filter((element): element is Element => !!element);
};

/** how far down from the map's top edge the controls over it reach, CSS pixels */
export const topControlsInsetPx = (map: MaplibreMap): number => {
  const mapTop = map.getContainer().getBoundingClientRect().top;
  return Math.max(
    0,
    ...topControlElements().map(
      (element) => element.getBoundingClientRect().bottom - mapTop
    )
  );
};

/**
 * The fov at which the photo is as big as the map allows: below the
 * controls at the top, above the bottom edge, inside the sides. The photo's
 * principal point sits on the map's centre, and for a camera whose principal
 * point is off the photo's centre (the 2026 side cameras', a sixth of the
 * height above it) the photo reaches further to one side than the other.
 * A portrait and a landscape photo come up the same height, the landscape
 * one wider. The long edge is 2 * focal length * `scaleFactor`, and
 * MapLibre's focal length in pixels is half the map's height over
 * tan(fov / 2).
 */
export const fitPreviewFov = (
  map: MaplibreMap,
  dataset: ObliqueDataset,
  cameraId: string
): number | null => {
  const canvas = map.getCanvas();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!(width > 0 && height > 0)) return null;
  const scaleFactor =
    dataset.previewScaleFactor ?? PREVIEW_IMAGE_BASE_SCALE_FACTOR;
  const sensor = sensorSizeOf(dataset, cameraId);
  // the photo's box per pixel of long edge; unknown is taken as square
  const aspect = sensor
    ? Math.max(sensor.widthPx, sensor.heightPx) /
      Math.min(sensor.widthPx, sensor.heightPx)
    : 1;
  const wide = sensor ? sensor.widthPx >= sensor.heightPx : null;
  const boxWidth = wide === false ? 1 / aspect : 1;
  const boxHeight = wide === true ? 1 / aspect : 1;
  // the photo's share above, below and beside the principal point, as the
  // preview's translate puts it
  const { xOffset, yOffset } = dataset.interiorOrientationOffsets[cameraId] ?? {
    xOffset: 0,
    yOffset: 0,
  };
  const above = (0.5 - yOffset) * boxHeight;
  const below = (0.5 + yOffset) * boxHeight;
  const beside = (0.5 + Math.abs(xOffset)) * boxWidth;
  const inset = topControlsInsetPx(map);
  const longEdge = Math.min(
    (height / 2 - inset - UI_GAP_PX) / above,
    (height / 2 - UI_GAP_PX) / below,
    (width / 2 - UI_GAP_PX) / beside
  );
  if (!(longEdge > 0)) return null;
  const fovDeg = (360 / Math.PI) * Math.atan((height * scaleFactor) / longEdge);
  return clamp(fovDeg, dataset.minFovDeg, dataset.maxFovDeg);
};

/**
 * The fov that shows a photo of `toDataset` as big as one of `fromDataset`
 * looked at `fovDeg`: the size goes with the lens's half-angle tangent
 * over the map's.
 */
export const fovKeepingPhotoSize = (
  fovDeg: number,
  fromDataset: ObliqueDataset,
  toDataset: ObliqueDataset
): number => {
  const from =
    fromDataset.previewScaleFactor ?? PREVIEW_IMAGE_BASE_SCALE_FACTOR;
  const to = toDataset.previewScaleFactor ?? PREVIEW_IMAGE_BASE_SCALE_FACTOR;
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360) * (to / from);
  return clamp(
    (360 / Math.PI) * Math.atan(tanHalf),
    toDataset.minFovDeg,
    toDataset.maxFovDeg
  );
};

type PhotoOf = { dataset: ObliqueDataset; cameraId: string };

/**
 * The fov for the next photo with the preview up: zoomed in or out as far
 * against its own fit as the current photo is against its fit. A fitted
 * photo so comes up fitted, whether the next is wider, narrower or turned
 * from landscape to portrait, and a zoomed one comes up zoomed as much.
 */
export const fovKeepingZoom = (
  map: MaplibreMap,
  fovDeg: number,
  from: PhotoOf,
  to: PhotoOf
): number => {
  const fitFrom = fitPreviewFov(map, from.dataset, from.cameraId);
  const fitTo = fitPreviewFov(map, to.dataset, to.cameraId);
  if (fitFrom === null || fitTo === null) {
    return fovKeepingPhotoSize(fovDeg, from.dataset, to.dataset);
  }
  const tanHalf = (deg: number) => Math.tan((deg * Math.PI) / 360);
  const zoomed = tanHalf(fovDeg) / tanHalf(fitFrom);
  return clamp(
    (360 / Math.PI) * Math.atan(tanHalf(fitTo) * zoomed),
    to.dataset.minFovDeg,
    to.dataset.maxFovDeg
  );
};
