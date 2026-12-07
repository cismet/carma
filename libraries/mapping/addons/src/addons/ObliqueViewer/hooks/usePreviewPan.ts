import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  clampPanOffset,
  readPreviewPan,
  registerPreviewPan,
  resetPreviewPan,
  setPreviewPan,
  unclampPanRange,
  type PanOffset,
} from "../utils/previewPan";
import { previewSize } from "./usePreviewSizeSync";

/**
 * How far the photo may grow past full detail: at 3 one photo pixel covers
 * three device pixels across.
 */
const MAX_OVERZOOM = 3;

/** a press that moves less than this is a click, which closes the preview */
const DRAG_THRESHOLD_PX = 4;

type PanLayout = {
  isVertical: boolean;
  imageAspectRatio: number;
  scaleFactor?: number;
  xOffset: number;
  yOffset: number;
  /** the photo's turn on the screen, degrees */
  rollDeg: number;
  /** the photo's full size in pixels; null while not known */
  nativeSize: { width: number; height: number } | null;
};

/**
 * Dragging the preview pans it: the photo and the map under it slide
 * together (see `previewPan`), kept so the photo's edges do not come inside
 * the screen. A press without a drag is still the click that closes the
 * preview; `guardClick` swallows the click a drag ends with. The wheel zoom
 * asks the registered controller for the shift at the new size, for the
 * size at which the photo covers the screen and for its largest size,
 * `MAX_OVERZOOM` times full detail. The shift is gone again when the preview
 * unmounts.
 */
export const usePreviewPan = ({
  map,
  rootRef,
  backdropRef,
  enabled,
  layout,
}: {
  map: MaplibreMap;
  rootRef: RefObject<HTMLElement>;
  backdropRef: RefObject<HTMLElement>;
  /** false while the image is hidden, e.g. during a hop to a sibling */
  enabled: boolean;
  layout: PanLayout;
}): { guardClick: (handler?: () => void) => () => void } => {
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const draggedRef = useRef(false);

  /** `offset` kept within the photo's edges, the photo grown by `scale` */
  const clampAt = useCallback(
    (offset: PanOffset, scale: number): PanOffset => {
      const root = rootRef.current;
      const { isVertical, imageAspectRatio, scaleFactor, xOffset, yOffset } =
        layoutRef.current;
      const size = previewSize(map, isVertical, imageAspectRatio, scaleFactor);
      if (!root || !size) return offset;
      return clampPanOffset(
        offset,
        { width: size.width * scale, height: size.height * scale },
        { xOffset, yOffset },
        { width: root.clientWidth, height: root.clientHeight }
      );
    },
    [map, rootRef]
  );

  // the clamp lifted, the controller registered, the shift undone on the way out
  useEffect(() => {
    const release = unclampPanRange(map);
    const unregister = registerPreviewPan(map, {
      offsetForScale: (scale) => {
        const { x, y } = readPreviewPan(map);
        return clampAt({ x: x * scale, y: y * scale }, scale);
      },
      coverScale: () => {
        const root = rootRef.current;
        const { isVertical, imageAspectRatio, scaleFactor, xOffset, yOffset, rollDeg } =
          layoutRef.current;
        const size = previewSize(map, isVertical, imageAspectRatio, scaleFactor);
        if (!root || !size) return null;
        // the turned photo, centred on the principal point, has to hold the
        // screen's turned bounding box; the principal point sits off the
        // photo's middle by the offsets, which costs twice that much size
        const roll = (Math.abs(rollDeg) * Math.PI) / 180;
        const cos = Math.cos(roll);
        const sin = Math.sin(roll);
        const width = root.clientWidth * cos + root.clientHeight * sin;
        const height = root.clientWidth * sin + root.clientHeight * cos;
        return Math.max(
          width / (size.width * (1 - 2 * Math.abs(xOffset))),
          height / (size.height * (1 - 2 * Math.abs(yOffset)))
        );
      },
      maxScale: () => {
        const { isVertical, imageAspectRatio, scaleFactor, nativeSize } =
          layoutRef.current;
        const size = previewSize(map, isVertical, imageAspectRatio, scaleFactor);
        if (!nativeSize || !size) return null;
        const ratio = window.devicePixelRatio || 1;
        return (MAX_OVERZOOM * nativeSize.width) / (size.width * ratio);
      },
    });
    return () => {
      unregister();
      resetPreviewPan(map);
      release();
    };
  }, [map, rootRef, clampAt]);

  // the drag, on the backdrop
  useEffect(() => {
    const element = backdropRef.current;
    if (!element) return undefined;
    let pointerId: number | null = null;
    let start = { x: 0, y: 0 };
    let startOffset: PanOffset = { x: 0, y: 0 };
    let dragging = false;
    let pending: PanOffset | null = null;
    let frame: number | null = null;

    const flush = () => {
      frame = null;
      if (pending) setPreviewPan(map, pending);
      pending = null;
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !enabledRef.current) return;
      pointerId = event.pointerId;
      start = { x: event.clientX, y: event.clientY };
      startOffset = readPreviewPan(map);
      dragging = false;
      draggedRef.current = false;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragging = true;
        draggedRef.current = true;
        element.setPointerCapture(event.pointerId);
        element.style.cursor = "grabbing";
      }
      pending = clampAt({ x: startOffset.x + dx, y: startOffset.y + dy }, 1);
      frame ??= requestAnimationFrame(flush);
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      if (dragging && element.hasPointerCapture(event.pointerId)) {
        element.releasePointerCapture(event.pointerId);
      }
      dragging = false;
      element.style.cursor = "";
    };

    element.addEventListener("pointerdown", onDown);
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerup", onUp);
    element.addEventListener("pointercancel", onUp);
    return () => {
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerup", onUp);
      element.removeEventListener("pointercancel", onUp);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [map, backdropRef, clampAt]);

  const guardClick = useCallback(
    (handler?: () => void) => () => {
      if (draggedRef.current) {
        draggedRef.current = false;
        return;
      }
      handler?.();
    },
    []
  );

  return { guardClick };
};
