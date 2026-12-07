import type { Map as MaplibreMap, PaddingOptions } from "maplibre-gl";

/**
 * Panning a zoomed-in preview: the photo and the map slide across the
 * screen together while the camera stays where the photo was taken.
 *
 * The slide is a lens shift: MapLibre's padding moves the point the camera
 * looks through (the principal point) away from the screen centre without
 * moving or turning the camera, so every map pixel shifts by the same
 * amount, exactly as the photo does when it is translated. The offset below
 * is that shift in CSS pixels, the principal point minus the screen centre.
 */

export type PanOffset = { x: number; y: number };

export const NO_PAN: PanOffset = { x: 0, y: 0 };

/** an event flag the viewer's own camera writes carry; see `whenMoveEnds` */
const PAN_EVENT = { obliqueFov: true };

/** the shift the map's padding makes */
export const readPanOffset = (map: MaplibreMap): PanOffset => {
  const { left = 0, right = 0, top = 0, bottom = 0 } = map.getPadding();
  return { x: (left - right) / 2, y: (top - bottom) / 2 };
};

/** the padding that shifts the principal point by `offset` */
export const paddingForPan = ({ x, y }: PanOffset): PaddingOptions => ({
  left: Math.max(0, 2 * x),
  right: Math.max(0, -2 * x),
  top: Math.max(0, 2 * y),
  bottom: Math.max(0, -2 * y),
});

const isPanned = (map: MaplibreMap): boolean => {
  const { x, y } = readPanOffset(map);
  return Math.abs(x) > 1e-3 || Math.abs(y) > 1e-3;
};

/** shifts map and preview to `offset` in one camera write */
export const setPanOffset = (map: MaplibreMap, offset: PanOffset): void => {
  map.jumpTo({ padding: paddingForPan(offset) }, PAN_EVENT);
};

/** back to the unshifted view, before a flight or when the preview closes */
export const resetPreviewPan = (map: MaplibreMap): void => {
  if (isPanned(map)) setPanOffset(map, NO_PAN);
};

/**
 * What the open preview tells the wheel zoom: the offset that keeps the
 * screen centre's spot on the photo in place when the photo grows by
 * `scale`, kept within the photo's edges at the new size.
 */
export type PreviewPanController = {
  offsetForScale: (scale: number) => PanOffset;
};

const controllers = new WeakMap<MaplibreMap, PreviewPanController>();

export const registerPreviewPan = (
  map: MaplibreMap,
  controller: PreviewPanController
): (() => void) => {
  controllers.set(map, controller);
  return () => {
    if (controllers.get(map) === controller) controllers.delete(map);
  };
};

export const previewPanController = (
  map: MaplibreMap
): PreviewPanController | null => controllers.get(map) ?? null;

/**
 * The range a pan offset may take along one axis: the photo's edges may not
 * come inside the screen, and the unshifted placement is always allowed
 * (a photo smaller than the screen does not pan at all).
 *
 * `imageStart` is where the photo's near edge lies at offset 0, `size` its
 * length, `screen` the screen's length, all in CSS pixels.
 */
const clampAxis = (
  value: number,
  imageStart: number,
  size: number,
  screen: number
): number => {
  // near edge at or before 0: value <= -imageStart; far edge at or past
  // the screen's end: value >= screen - imageStart - size
  const low = Math.min(0, screen - imageStart - size);
  const high = Math.max(0, -imageStart);
  return Math.min(high, Math.max(low, value));
};

/**
 * `offset` kept so the photo still covers the screen where it can. The
 * photo's box at offset 0 is centred on the screen centre plus the
 * principal point's offsets; the roll is left out.
 */
export const clampPanOffset = (
  offset: PanOffset,
  size: { width: number; height: number },
  principal: { xOffset: number; yOffset: number },
  screen: { width: number; height: number }
): PanOffset => ({
  x: clampAxis(
    offset.x,
    screen.width / 2 + (principal.xOffset - 0.5) * size.width,
    size.width,
    screen.width
  ),
  y: clampAxis(
    offset.y,
    screen.height / 2 + (principal.yOffset - 0.5) * size.height,
    size.height,
    screen.height
  ),
});

/*
 * MapLibre keeps the shifted principal point on the screen: its edge
 * insets clamp the centre they compute to the viewport, so padding can
 * shift the view by half the screen at most. A photo zoomed in further
 * needs more, and the projection is just as exact beyond it. While a
 * preview is open the clamp is lifted on the insets' prototype (internal
 * API, maplibre-gl 5.x: `transform._helper._edgeInsets.getCenter`); if
 * that shape is not found, panning keeps MapLibre's limit.
 */

type PointLike = { x: number; y: number };
type EdgeInsetsLike = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  getCenter: (width: number, height: number) => PointLike;
};

let unclampUsers = 0;
let restoreClamp: (() => void) | null = null;

const edgeInsetsOf = (map: MaplibreMap): EdgeInsetsLike | null => {
  const transform = (map as unknown as { transform?: unknown }).transform as
    | { _helper?: { _edgeInsets?: EdgeInsetsLike } }
    | undefined;
  const insets = transform?._helper?._edgeInsets;
  return insets && typeof insets.getCenter === "function" ? insets : null;
};

/** lifts the clamp while the returned release has not been called */
export const unclampPanRange = (map: MaplibreMap): (() => void) => {
  unclampUsers += 1;
  if (unclampUsers === 1) {
    const insets = edgeInsetsOf(map);
    const proto = insets
      ? (Object.getPrototypeOf(insets) as EdgeInsetsLike)
      : null;
    if (insets && proto) {
      const clamped = proto.getCenter;
      const PointType = (clamped.call(insets, 0, 0) as object)
        .constructor as new (x: number, y: number) => PointLike;
      proto.getCenter = function getCenter(
        this: EdgeInsetsLike,
        width: number,
        height: number
      ) {
        return new PointType(
          (this.left + width - this.right) / 2,
          (this.top + height - this.bottom) / 2
        );
      };
      restoreClamp = () => {
        proto.getCenter = clamped;
      };
    } else {
      console.debug("[OBLIQUE PAN] edge insets not found; pan range stays clamped");
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    unclampUsers -= 1;
    if (unclampUsers === 0) {
      restoreClamp?.();
      restoreClamp = null;
    }
  };
};
