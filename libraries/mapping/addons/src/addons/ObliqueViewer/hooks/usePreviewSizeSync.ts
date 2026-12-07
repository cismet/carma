import { useEffect, type RefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { PREVIEW_IMAGE_BASE_SCALE_FACTOR } from "../config";
import { readCameraToCenterDistancePx } from "../utils/cameraMath";

export const PREVIEW_WIDTH_VAR = "--oblique-preview-width";
export const PREVIEW_HEIGHT_VAR = "--oblique-preview-height";

/**
 * The preview's size in CSS pixels at the map's current camera, or null
 * before the camera has a focal length. `scaleFactor` is the tan of the
 * half field of view along the sensor's long edge.
 */
export const previewSize = (
  map: MaplibreMap,
  isVertical: boolean,
  imageAspectRatio: number,
  scaleFactor = PREVIEW_IMAGE_BASE_SCALE_FACTOR
): { width: number; height: number } | null => {
  const base = 2 * readCameraToCenterDistancePx(map) * scaleFactor;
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
 * and the map together without a React render in between.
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
    const sync = () => {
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
    return () => {
      map.off("render", sync);
      map.off("resize", sync);
      root.style.removeProperty(PREVIEW_WIDTH_VAR);
      root.style.removeProperty(PREVIEW_HEIGHT_VAR);
    };
  }, [map, rootRef, enabled, isVertical, imageAspectRatio, scaleFactor]);
};
