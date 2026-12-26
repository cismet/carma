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

/*
 * Past the point where the photo covers the screen, the map is hidden
 * under it, and narrowing the map's field of view further would only load
 * finer tiles nobody sees. From there the photo alone grows: the photo
 * scale enlarges it about the screen centre, on top of the size the
 * camera gives it. The map keeps the shift that scale undoes, so the
 * photo's own shift is the map's times the scale, and back at scale 1 the
 * two meet again where they were.
 */

const photoScales = new WeakMap<MaplibreMap, number>();
const photoScaleListeners = new WeakMap<MaplibreMap, Set<() => void>>();

/** how much the photo is enlarged beyond the size the camera gives it */
export const readPhotoScale = (map: MaplibreMap): number =>
  photoScales.get(map) ?? 1;

/** sets the photo scale, at least 1, and tells those drawing the photo */
export const setPhotoScale = (map: MaplibreMap, scale: number): void => {
  const next = Math.max(1, scale);
  if (Math.abs(next - readPhotoScale(map)) < 1e-9) return;
  if (next - 1 < 1e-9) photoScales.delete(map);
  else photoScales.set(map, next);
  photoScaleListeners.get(map)?.forEach((listener) => listener());
};

/** calls `listener` whenever the photo scale changes */
export const onPhotoScale = (
  map: MaplibreMap,
  listener: () => void
): (() => void) => {
  let listeners = photoScaleListeners.get(map);
  if (!listeners) {
    listeners = new Set();
    photoScaleListeners.set(map, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** the photo's shift on the screen: the map's, grown with the photo scale */
export const readPreviewPan = (map: MaplibreMap): PanOffset => {
  const { x, y } = readPanOffset(map);
  const scale = readPhotoScale(map);
  return { x: x * scale, y: y * scale };
};

/** shifts the photo to `offset`, the map by what the photo scale leaves */
export const setPreviewPan = (map: MaplibreMap, offset: PanOffset): void => {
  const scale = readPhotoScale(map);
  setPanOffset(map, { x: offset.x / scale, y: offset.y / scale });
};

/** back to the unshifted view, before a flight or when the preview closes */
export const resetPreviewPan = (map: MaplibreMap): void => {
  setPhotoScale(map, 1);
  if (isPanned(map)) setPanOffset(map, NO_PAN);
};

/**
 * What the open preview tells the wheel zoom, all relative to the photo's
 * size on the screen now: the offset that keeps the screen centre's spot
 * on the photo in place when the photo grows by `scale` (kept within the
 * photo's edges at the new size), the growth at which the photo covers
 * the screen, and the growth at which the photo reaches its largest size
 * (null while the photo's pixel size is not known).
 */
export type PreviewPanController = {
  offsetForScale: (scale: number) => PanOffset;
  coverScale: () => number | null;
  maxScale: () => number | null;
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
