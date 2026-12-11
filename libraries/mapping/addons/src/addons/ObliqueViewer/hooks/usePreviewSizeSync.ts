import { useEffect, type RefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { PREVIEW_IMAGE_BASE_SCALE_FACTOR } from "../config";
import { readCameraToCenterDistancePx } from "../utils/cameraMath";
import {
  onPhotoScale,
  readPhotoScale,
  readPreviewPan,
} from "../utils/previewPan";

export const PREVIEW_WIDTH_VAR = "--oblique-preview-width";
export const PREVIEW_HEIGHT_VAR = "--oblique-preview-height";
/** the pan's shift of the principal point from the screen centre */
export const PREVIEW_PAN_X_VAR = "--oblique-preview-pan-x";
export const PREVIEW_PAN_Y_VAR = "--oblique-preview-pan-y";

/**
 * The preview's size in CSS pixels at the map's current camera, enlarged
 * by the photo scale, or null before the camera has a focal length.
 * `scaleFactor` is the tan of the half field of view along the sensor's
 * long edge.
 */
export const previewSize = (
  map: MaplibreMap,
  isVertical: boolean,
  imageAspectRatio: number,
  scaleFactor = PREVIEW_IMAGE_BASE_SCALE_FACTOR
): { width: number; height: number } | null => {
  const base =
    2 * readCameraToCenterDistancePx(map) * scaleFactor * readPhotoScale(map);
  if (!(base > 0)) return null;
  return {
    width: base * (isVertical ? imageAspectRatio : 1),
    height: base * (isVertical ? 1 : 1 / imageAspectRatio),
  };
};

/**
 * Keeps the preview the size the camera makes it: the image's long edge is
 * twice the focal length in CSS pixels times the sensor's half-fov tangent,
 * and MapLibre's camera-to-centre distance is that focal length. Written as
 * CSS variables on every rendered frame, so a wheel zoom scales the image
 * and the map together without a React render in between. The pan's shift
 * (the map's padding, grown with the photo scale) is written alongside, so
 * a drag moves both alike. A change of the photo scale alone syncs too.
 */
export const usePreviewSizeSync = ({
  map,
  rootRef,
  enabled,
  isVertical,
  imageAspectRatio,
  scaleFactor,
}: {
  map: MaplibreMap | null;
  rootRef: RefObject<HTMLElement>;
  enabled: boolean;
  isVertical: boolean;
  imageAspectRatio: number;
  scaleFactor?: number;
}): void => {
  useEffect(() => {
    const root = rootRef.current;
    if (!map || !enabled || !root) return undefined;

    let applied: { width: number; height: number } | null = null;
    let appliedPan: { x: number; y: number } | null = null;
    const sync = () => {
      const pan = readPreviewPan(map);
      if (appliedPan?.x !== pan.x || appliedPan.y !== pan.y) {
        appliedPan = pan;
        root.style.setProperty(PREVIEW_PAN_X_VAR, `${pan.x}px`);
        root.style.setProperty(PREVIEW_PAN_Y_VAR, `${pan.y}px`);
      }
      const size = previewSize(map, isVertical, imageAspectRatio, scaleFactor);
      if (!size) return;
      const { width, height } = size;
      if (applied?.width === width && applied.height === height) return;
      applied = { width, height };
      root.style.setProperty(PREVIEW_WIDTH_VAR, `${width}px`);
      root.style.setProperty(PREVIEW_HEIGHT_VAR, `${height}px`);
    };

    sync();
    map.on("render", sync);
    map.on("resize", sync);
    const stopScale = onPhotoScale(map, sync);
    return () => {
      stopScale();
      map.off("render", sync);
      map.off("resize", sync);
      root.style.removeProperty(PREVIEW_WIDTH_VAR);
      root.style.removeProperty(PREVIEW_HEIGHT_VAR);
      root.style.removeProperty(PREVIEW_PAN_X_VAR);
      root.style.removeProperty(PREVIEW_PAN_Y_VAR);
    };
  }, [map, rootRef, enabled, isVertical, imageAspectRatio, scaleFactor]);
};
