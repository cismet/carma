import { useEffect, type MutableRefObject } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { stageHostOf } from "../../comparing/stage/stage-host";
import {
  clamp,
  zoomKeepingCameraForFov,
  type TweenHandle,
} from "../utils/cameraMath";
import { setFov, tweenFov } from "../utils/obliqueCamera";
import { paddingForPan, previewPanController } from "../utils/previewPan";

/**
 * The wheel changes the field of view instead of the zoom while the viewer
 * is on: the camera stays where it is and the picture narrows or widens,
 * which is what keeps a preview aligned with the map under it. Every fov
 * step re-solves the zoom so the camera does not move. Attached to the
 * map's wrapper rather than the canvas, so the preview's backdrop gets it
 * as well.
 *
 * A trackpad or Magic Mouse sends one small step per frame. Restarting an
 * eased tween on each of them left most frames at the tween's start, so
 * the view stood still and jumped. Those steps are now applied as they
 * come, at most one change per frame and without easing: the device's
 * stream is smooth already and carries its own momentum, and the map only
 * redraws while events arrive. A mouse wheel notch is one big step and is
 * still eased, chained onto a running notch's target.
 */

const WHEEL_ZOOM_DELTA = 0.08;
const PIXEL_WHEEL_DELTA_PER_STEP = 100;
const LINE_WHEEL_DELTA_PER_STEP = 3;

/** how long a wheel notch is eased */
const NOTCH_ANIMATION_MS = 200;
/**
 * Chrome and Safari on macOS report a mouse wheel notch as a
 * multiple of this; a trackpad's or Magic Mouse's steps are not (the test
 * MapLibre's scroll zoom uses)
 */
const MAC_WHEEL_NOTCH_DELTA = 4.000244140625;
/**
 * Chrome and Edge on Windows report a notch as about 100 px, a multiple of
 * nothing in particular. A pixel step at least this big that starts after
 * a pause, or follows a notch, is taken as one; a trackpad or Magic Mouse
 * streams steps far smaller, one per frame.
 */
const BIG_PIXEL_NOTCH_DELTA = 50;
const NOTCH_PAUSE_MS = 50;

/** the zoom delta as a fraction, from whatever unit the wheel reports */
const readWheelZoomDelta = (event: WheelEvent): number => {
  const absoluteDeltaY = Math.abs(event.deltaY);
  if (!Number.isFinite(absoluteDeltaY) || absoluteDeltaY <= 0) return 0;
  const steps =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? absoluteDeltaY / LINE_WHEEL_DELTA_PER_STEP
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
      ? absoluteDeltaY
      : absoluteDeltaY / PIXEL_WHEEL_DELTA_PER_STEP;
  return steps * WHEEL_ZOOM_DELTA;
};

/** the fov one wheel event asks for, starting from `base` */
const fovAfterWheel = (
  event: WheelEvent,
  base: number,
  minFovDeg: number,
  maxFovDeg: number
): number | null => {
  const delta = readWheelZoomDelta(event);
  if (delta <= 0) return null;
  const next = clamp(
    event.deltaY > 0 ? base * (1 + delta) : base / (1 + delta),
    minFovDeg,
    maxFovDeg
  );
  return Math.abs(next - base) < 1e-4 ? null : next;
};

/** a mouse wheel notch rather than a trackpad or Magic Mouse step */
const isWheelNotch = (
  event: WheelEvent,
  msSincePrevious: number,
  previousWasNotch: boolean
): boolean =>
  event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
  (event.deltaY !== 0 && event.deltaY % MAC_WHEEL_NOTCH_DELTA === 0) ||
  (Math.abs(event.deltaY) >= BIG_PIXEL_NOTCH_DELTA &&
    (previousWasNotch || msSincePrevious > NOTCH_PAUSE_MS));

/**
 * fov and zoom moved together so the camera stays put. A panned preview's
 * shift grows with the photo, so the spot at the screen centre stays.
 */
export const applyFovKeepingCamera = (map: MaplibreMap, fovDeg: number): void => {
  const currentFov = map.getVerticalFieldOfView();
  const zoom = zoomKeepingCameraForFov(map.getZoom(), currentFov, fovDeg);
  const pan = previewPanController(map);
  // the photo's size goes with the focal length, 1 / tan(fov / 2)
  const scale =
    Math.tan((currentFov * Math.PI) / 360) / Math.tan((fovDeg * Math.PI) / 360);
  setFov(map, fovDeg);
  map.jumpTo(
    pan ? { zoom, padding: paddingForPan(pan.offsetForScale(scale)) } : { zoom },
    { obliqueFov: true }
  );
};

type WheelHandler = {
  onWheel: (event: WheelEvent) => void;
  dispose: () => void;
};

type HandlerOptions = {
  map: MaplibreMap;
  minFovDeg: number;
  maxFovDeg: number;
  busyRef: MutableRefObject<boolean>;
};

/** the wheel's handler: smooth steps per frame, notches eased */
const wheelHandler = ({
  map,
  minFovDeg,
  maxFovDeg,
  busyRef,
}: HandlerOptions): WheelHandler => {
  let pending: number | null = null;
  let frame: number | null = null;
  let notchTarget: number | null = null;
  let notchTween: TweenHandle | null = null;
  let previousTime = Number.NEGATIVE_INFINITY;
  let previousWasNotch = false;

  const cancelNotch = () => {
    notchTween?.cancel();
    notchTween = null;
    notchTarget = null;
  };

  const flush = () => {
    frame = null;
    if (pending === null || busyRef.current) {
      pending = null;
      return;
    }
    applyFovKeepingCamera(map, pending);
    pending = null;
  };

  return {
    onWheel: (event) => {
      if (busyRef.current) return;
      const notch = isWheelNotch(
        event,
        event.timeStamp - previousTime,
        previousWasNotch
      );
      previousTime = event.timeStamp;
      previousWasNotch = notch;
      if (notch) {
        const next = fovAfterWheel(
          event,
          notchTarget ?? pending ?? map.getVerticalFieldOfView(),
          minFovDeg,
          maxFovDeg
        );
        if (next === null) return;
        notchTween?.cancel();
        notchTarget = next;
        notchTween = tweenFov(
          map,
          next,
          NOTCH_ANIMATION_MS,
          (fov) => applyFovKeepingCamera(map, fov),
          () => {
            if (notchTarget === next) notchTarget = null;
            notchTween = null;
          }
        );
        return;
      }
      // a smooth step takes over from a notch still easing
      cancelNotch();
      const next = fovAfterWheel(
        event,
        pending ?? map.getVerticalFieldOfView(),
        minFovDeg,
        maxFovDeg
      );
      if (next === null) return;
      pending = next;
      frame ??= requestAnimationFrame(flush);
    },
    dispose: () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      pending = null;
      cancelNotch();
    },
  };
};

export const useFovWheelZoom = ({
  map,
  enabled,
  minFovDeg,
  maxFovDeg,
  busyRef,
}: {
  map: MaplibreMap | null;
  enabled: boolean;
  minFovDeg: number;
  maxFovDeg: number;
  /** a flight is running; the wheel is ignored meanwhile */
  busyRef: MutableRefObject<boolean>;
}): void => {
  useEffect(() => {
    if (!map || !enabled) return undefined;
    const host = stageHostOf(map);
    const handler = wheelHandler({ map, minFovDeg, maxFovDeg, busyRef });

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      handler.onWheel(event);
    };

    host.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => {
      host.removeEventListener("wheel", onWheel, { capture: true });
      handler.dispose();
    };
  }, [map, enabled, minFovDeg, maxFovDeg, busyRef]);
};
