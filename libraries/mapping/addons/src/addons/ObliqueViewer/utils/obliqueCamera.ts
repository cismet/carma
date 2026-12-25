import type { Map as MaplibreMap } from "maplibre-gl";

import { Easing } from "@carma-commons/math";
import {
  setCameraRestrictionOverride,
  type CameraRestriction,
} from "@carma-mapping/engines/maplibre";

import type { AnimationConfig, ObliqueDataset } from "../types";
import {
  degToRad,
  radToDeg,
  tween,
  zoomForCameraDistance,
  type TweenHandle,
} from "./cameraMath";
import { findClosestCardinalIndex, getCardinalHeadings } from "./orientation";

/**
 * The camera moves the viewer makes on the MapLibre map, as plain functions
 * over the map: the climb to browsing height on switch-on, the way back on
 * switch-off, and turning to a sector. Tilt, direction and field of view
 * stay the user's while browsing; nothing holds them.
 *
 * The map's own field of view is animated alongside the eases, which
 * MapLibre has no option for; every fov write fires its own move events, so
 * they carry a marker and the flight-end detection skips them.
 */

/** the owner the viewer holds its camera-restriction override under */
export const OBLIQUE_RESTRICTION_OWNER = "obliqueViewer";

/** what a flight to an image may need; MapLibre allows up to 180 */
export const FREE_MAX_PITCH_DEG = 85;

/** attached to the move events the viewer's own fov writes fire */
const OBLIQUE_FOV_EVENT = { obliqueFov: true };

export const setFov = (map: MaplibreMap, fovDeg: number): void => {
  map.setVerticalFieldOfView(fovDeg, OBLIQUE_FOV_EVENT);
};

/** let the user and the flights to images take any tilt */
export const freePitch = (map: MaplibreMap): void => {
  map.setMinPitch(0);
  setCameraRestrictionOverride(
    map,
    { restricted: false, maxPitch: FREE_MAX_PITCH_DEG },
    OBLIQUE_RESTRICTION_OWNER
  );
};

/**
 * Let a flight take a tilt beyond the free one: a photo shot level or
 * looking up (pitch 90 or more). MapLibre works the centre out for the pitch
 * asked for and then clamps the pitch to its maximum, which puts the camera
 * kilometres away from the pose. The viewer's override goes back with
 * `releaseCamera`.
 */
export const allowPitch = (map: MaplibreMap, pitchDeg: number): void => {
  if (pitchDeg <= map.getMaxPitch()) return;
  setCameraRestrictionOverride(
    map,
    { restricted: false, maxPitch: Math.min(180, Math.ceil(pitchDeg) + 1) },
    OBLIQUE_RESTRICTION_OWNER
  );
};

/** hand the camera back to whoever restricted it before */
export const releaseCamera = (map: MaplibreMap): void => {
  map.setMinPitch(0);
  // a flight takes the centre off the ground; whatever state the viewer
  // leaves in, the map gets its centre back on it
  map.setCenterClampedToGround(true);
  setCameraRestrictionOverride(map, null, OBLIQUE_RESTRICTION_OWNER);
};

/**
 * Resolves when the running ease ends. The viewer's own fov writes fire
 * `moveend` as well and are skipped; a timeout a little past the ease's
 * duration guards against an ease that never reports back.
 */
export const whenMoveEnds = (
  map: MaplibreMap,
  durationMs: number
): Promise<void> =>
  new Promise((resolve) => {
    let timeoutId: number | undefined;
    const handler = (event: { obliqueFov?: boolean }) => {
      if (event.obliqueFov) return;
      map.off("moveend", handler);
      window.clearTimeout(timeoutId);
      resolve();
    };
    map.on("moveend", handler);
    timeoutId = window.setTimeout(() => {
      map.off("moveend", handler);
      resolve();
    }, durationMs + 500);
  });

export type CameraFlight = {
  /** settles when the flight is over, cancelled or not */
  done: Promise<void>;
  /** stop the fov tween and the ease where they are */
  cancel: () => void;
};

const resolveAnimation = (
  config: AnimationConfig | undefined,
  fallbackDurationMs: number
) => ({
  duration: config?.duration ?? fallbackDurationMs,
  easing: config?.easingFunction ?? Easing.LINEAR_NONE,
});

/** whether the terrain is on; switched on from the given source if it is there */
export const ensureTerrain = (map: MaplibreMap, sourceId: string): boolean => {
  if (map.getTerrain()) return false;
  if (!map.getSource(sourceId)) {
    console.warn(
      `[OBLIQUE] terrain source "${sourceId}" is not in the style; the preview will not line up with the ground`
    );
    return false;
  }
  map.setTerrain({ source: sourceId, exaggeration: 1 });
  return true;
};

/** the strip heading nearest to where the map looks now, in MapLibre degrees */
export const nearestStripBearingDeg = (
  bearingDeg: number,
  headingOffsetDeg: number
): number => {
  const headings = getCardinalHeadings(degToRad(headingOffsetDeg));
  return radToDeg(
    headings[findClosestCardinalIndex(degToRad(bearingDeg), headings)]
  );
};

/** where the camera looks: enough to fly back to it */
export type CameraView = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
  fovDeg: number;
};

/**
 * Above this tilt the browsing height is worked out as if the camera were
 * tilted this far, so a camera near the horizon does not back off for
 * kilometres to reach it.
 */
const MAX_HEIGHT_PITCH_DEG = 60;

/**
 * Climb or sink to the browsing height above the centre, roughly where the
 * plane flew. Tilt, direction and field of view stay as they are.
 */
export const enterObliqueView = (
  map: MaplibreMap,
  dataset: ObliqueDataset
): CameraFlight => {
  const { duration, easing } = resolveAnimation(
    dataset.animations.enterObliqueMode,
    1400
  );
  const center = map.getCenter();
  const pitch = Math.min(map.getPitch(), MAX_HEIGHT_PITCH_DEG);
  const distanceM = dataset.cameraHeightAboveCenter / Math.cos(degToRad(pitch));
  const zoom = zoomForCameraDistance(
    distanceM,
    map.transform.height,
    map.getVerticalFieldOfView(),
    center.lat
  );
  map.easeTo({ zoom, duration, easing, essential: true });
  return {
    done: whenMoveEnds(map, duration),
    cancel: () => map.stop(),
  };
};

/**
 * Tween the fov alongside an ease that has just started. With terrain on,
 * the ease moves a copy of the camera and writes all of it back on every
 * frame, the fov included, so a fov set on the map alone is undone until
 * the ease ends; the tween sets it on that copy too.
 */
export const tweenFovWithEase = (
  map: MaplibreMap,
  fromFov: number,
  toFov: number,
  durationMs: number,
  easing: (t: number) => number
) => {
  const easeCamera = map._requestedCameraState;
  return tween({
    from: fromFov,
    to: toFov,
    durationMs,
    easing,
    onUpdate: (value) => {
      easeCamera?.setFov(value);
      setFov(map, value);
    },
  });
};

/**
 * Put the centre back on the ground without moving the camera: the centre
 * and zoom are re-solved for the terrain under the current view first, so
 * clamping finds nothing to correct.
 */
export const restoreCenterOnGround = (map: MaplibreMap): void => {
  // A level or upward view has no ground under its centre: MapLibre would
  // put the centre 10 km out and drop the zoom with it, so only a far band
  // of tiles loads. The centre the flight set a short way along the view
  // stays.
  if (Math.cos(degToRad(map.getPitch())) <= 0.1) return;
  const terrain = map.terrain;
  if (terrain) {
    map.transform.recalculateZoomAndCenter(terrain);
  }
  map.setCenterClampedToGround(true);
  map.jumpTo(
    {
      center: map.getCenter(),
      zoom: map.getZoom(),
      elevation: map.getCenterElevation(),
    },
    { obliqueFov: true }
  );
};

/**
 * Switch-off. On a free map the camera stays where browsing left it, tilt
 * and direction included, with the centre back on the ground; the tilt only
 * comes down to what the map allows without the viewer. A restricted map
 * would snap to flat and north-up anyway, so there the camera eases back to
 * the tilt and direction it had before switch-on. Either way the field of
 * view goes back to the one from before.
 */
export const leaveObliqueView = (
  map: MaplibreMap,
  dataset: ObliqueDataset,
  before: Pick<CameraView, "pitch" | "bearing" | "fovDeg">,
  restriction: CameraRestriction | null
): CameraFlight => {
  const { duration, easing } = resolveAnimation(
    dataset.animations.leaveObliqueMode,
    1100
  );
  const startFov = map.getVerticalFieldOfView();
  const free = !restriction?.restricted;
  if (free) restoreCenterOnGround(map);
  map.easeTo({
    // a dropped photo's preview may have rolled the camera
    roll: 0,
    // a step's slide that kept the outline clear of the controls (see
    // `outlineFit.ts`) goes with the viewer
    padding: { top: 0, bottom: 0, left: 0, right: 0 },
    ...(free
      ? {
          pitch: Math.min(
            map.getPitch(),
            restriction?.maxPitch ?? FREE_MAX_PITCH_DEG
          ),
        }
      : { pitch: before.pitch, bearing: before.bearing }),
    duration,
    easing,
    essential: true,
  });
  const fovTween = tweenFovWithEase(
    map,
    startFov,
    before.fovDeg,
    duration,
    easing
  );
  return {
    done: whenMoveEnds(map, duration).then(() => {
      fovTween.cancel();
      setFov(map, before.fovDeg);
    }),
    cancel: () => {
      fovTween.cancel();
      map.stop();
    },
  };
};

/** turn around the centre to a bearing */
export const turnTo = (
  map: MaplibreMap,
  bearingDeg: number,
  animation: AnimationConfig | undefined
): CameraFlight => {
  const { duration, easing } = resolveAnimation(animation, 1000);
  map.easeTo({ bearing: bearingDeg, duration, easing, essential: true });
  return {
    done: whenMoveEnds(map, duration),
    cancel: () => map.stop(),
  };
};

/** a tween of the map's fov alone, for the wheel zoom */
export const tweenFov = (
  map: MaplibreMap,
  toFovDeg: number,
  durationMs: number,
  onFrame: (fovDeg: number) => void,
  onComplete?: () => void,
  /** where the tween starts; the map's fov when left out */
  fromFovDeg?: number
): TweenHandle =>
  tween({
    from: fromFovDeg ?? map.getVerticalFieldOfView(),
    to: toFovDeg,
    durationMs,
    easing: Easing.CUBIC_OUT,
    onUpdate: onFrame,
    onComplete,
  });
