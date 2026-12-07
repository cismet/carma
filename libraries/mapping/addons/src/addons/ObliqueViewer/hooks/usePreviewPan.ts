import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  clampPanOffset,
  readPanOffset,
  registerPreviewPan,
  resetPreviewPan,
  setPanOffset,
  unclampPanRange,
  type PanOffset,
} from "../utils/previewPan";
import { previewSize } from "./usePreviewSizeSync";

/** a press that moves less than this is a click, which closes the preview */
const DRAG_THRESHOLD_PX = 4;

type PanLayout = {
  isVertical: boolean;
  imageAspectRatio: number;
  scaleFactor?: number;
  xOffset: number;
  yOffset: number;
};

/**
 * Dragging the preview pans it: the photo and the map under it slide
 * together (see `previewPan`), kept so the photo's edges do not come inside
 * the screen. A press without a drag is still the click that closes the
 * preview; `guardClick` swallows the click a drag ends with. The wheel zoom
 * asks the registered controller for the shift at the new size. The shift
 * is gone again when the preview unmounts.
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
        const { x, y } = readPanOffset(map);
        return clampAt({ x: x * scale, y: y * scale }, scale);
      },
    });
    return () => {
      unregister();
      resetPreviewPan(map);
      release();
    };
  }, [map, clampAt]);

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
      if (pending) setPanOffset(map, pending);
      pending = null;
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !enabledRef.current) return;
      pointerId = event.pointerId;
      start = { x: event.clientX, y: event.clientY };
      startOffset = readPanOffset(map);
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
