import {
  MercatorCoordinate,
  type CameraOptions,
  type Map as MaplibreMap,
} from "maplibre-gl";

import { Easing } from "@carma-commons/math";
import type { Altitude, Coordinates } from "@carma-geo/data-structures";
import { ellipsoidalToDhhn2016Height } from "@carma-geo/proj";

import type {
  AnimationConfig,
  ObliqueDataset,
  ObliqueHeightDatum,
  ObliqueImageRecord,
  ObliquePose,
} from "../types";
import {
  degToRad,
  dynamicDurationMs,
  groundDistanceM,
  tween,
} from "./cameraMath";
import { computePose } from "./exteriorOrientation";
import {
  allowPitch,
  setFov,
  tweenFovWithEase,
  whenMoveEnds,
  type CameraFlight,
  type CameraView,
} from "./obliqueCamera";
import { resetPreviewPan } from "./previewPan";

/**
 * The flight to an image: the camera to the perspective centre, looking
 * the way the image was shot.
 *
 * MapLibre places a camera by centre, zoom, bearing and pitch, and works
 * the centre out from the camera on a plane at the centre's elevation.
 * With the centre clamped to the ground that elevation follows the terrain
 * tiles as they arrive, and the camera with it. The flight therefore takes
 * the centre off the ground for its duration and the preview's, so the
 * pose stays what was asked for; the viewer puts it back on the way out.
 */

/** the flight strips were flown in UTM zone 32 */
const UTM_ZONE = 32;

/** metres of camera error a landed flight is allowed before a corrective jump */
const CAMERA_TOLERANCE_M = 0.5;
const ANGLE_TOLERANCE_DEG = 0.05;
const MAX_CORRECTIONS = 3;

/**
 * MapLibre's roll for a pose's roll. A positive pose roll has the image's
 * right side down, and the preview turns such an image clockwise over a
 * level map; a rolled camera has to turn the scene counter-clockwise by as
 * much instead, which by MapLibre's matrices (`rotateZ(-roll)` after the
 * y flip, the same as the bearing) is a positive roll. Set against the
 * dropped 437048 photo; flip it if the photo and the map turn apart.
 */
export const CAMERA_ROLL_SIGN = 1;

/** the pose of a record, computed on first use and kept on the record */
export const poseOf = (
  record: ObliqueImageRecord,
  dataset: ObliqueDataset
): ObliquePose => {
  if (!record.pose) {
    record.pose = computePose(
      record,
      [record.centerWGS84[0], record.centerWGS84[1]],
      dataset.cameraIdToUpVector[record.cameraId]
    );
  }
  return record.pose;
};

/**
 * The altitude the camera flies to: the served z, in the terrain's frame.
 * A dataset whose z is ellipsoidal is brought down by the geoid undulation
 * first; the offset is for fine tuning against a building edge.
 */
export const resolveCameraAltitude = async (
  record: ObliqueImageRecord,
  heightDatum: ObliqueHeightDatum,
  heightOffset: number
): Promise<number> => {
  if (heightDatum === "ellipsoidal") {
    const coordinate = {
      east: record.x,
      north: record.y,
      zone: UTM_ZONE,
    } as unknown as Coordinates.ETRS89UTM;
    const height = await ellipsoidalToDhhn2016Height(
      coordinate,
      record.z as unknown as Altitude.EllipsoidalWGS84Meters
    );
    return Number(height) + heightOffset;
  }
  return record.z + heightOffset;
};

/**
 * Below this downward share of the view direction MapLibre puts the centre
 * 10 km out along the view (and above a camera looking up). The zoom that
 * goes with it is too coarse for the tiles around the camera to load: a
 * photo from the street shows a far band of the town and nothing near.
 */
const LEVEL_DOWNWARD = 0.1;
/** where the centre goes for a level or upward view, metres along the view */
const LEVEL_CENTER_DISTANCE_M = 300;

/**
 * The camera options that put the camera at a point with a rotation.
 * Views tilted down keep MapLibre's own centre on the plane below; level
 * and upward views get their centre a short way along the view, at that
 * point's height.
 */
export const cameraOptionsForPose = (
  map: MaplibreMap,
  lngLat: [number, number],
  altitude: number,
  bearingDeg: number,
  pitchDeg: number,
  rollDeg: number
): CameraOptions => {
  const downward = Math.cos(degToRad(pitchDeg));
  if (downward > LEVEL_DOWNWARD) {
    return map.calculateCameraOptionsFromCameraLngLatAltRotation(
      lngLat,
      altitude,
      bearingDeg,
      pitchDeg,
      rollDeg
    );
  }
  const distance = LEVEL_CENTER_DISTANCE_M;
  const camera = MercatorCoordinate.fromLngLat(lngLat, altitude);
  const ahead =
    distance *
    Math.sin(degToRad(pitchDeg)) *
    camera.meterInMercatorCoordinateUnits();
  const bearing = degToRad(bearingDeg);
  const center = new MercatorCoordinate(
    camera.x + Math.sin(bearing) * ahead,
    camera.y - Math.cos(bearing) * ahead
  ).toLngLat();
  // MapLibre's zoom for a camera this far from the centre
  const { height, fovInRadians, tileSize } = map.transform;
  const distanceMercator =
    distance *
    MercatorCoordinate.fromLngLat(center).meterInMercatorCoordinateUnits();
  const zoom = Math.log2(
    height / 2 / Math.tan(fovInRadians / 2) / distanceMercator / tileSize
  );
  return {
    center,
    elevation: altitude - distance * downward,
    zoom,
    bearing: bearingDeg,
    pitch: pitchDeg,
    roll: rollDeg,
  };
};

/**
 * A flight to a level or upward pose. MapLibre's ease interpolates centre,
 * zoom and tilt, and with a centre a short way along a level view that
 * takes the camera up hundreds of metres and keeps the tilt from following.
 * Here the camera itself moves on a straight line, with direction, tilt,
 * roll and field of view eased along, and every frame is put together the
 * way the landing is.
 */
const flyCameraPath = (
  map: MaplibreMap,
  to: {
    lngLat: [number, number];
    altitude: number;
    bearingDeg: number;
    pitchDeg: number;
    rollDeg: number;
    fovDeg: number;
  },
  durationMs: number,
  easing: (t: number) => number
): CameraFlight => {
  const camera = map.transform.getCameraLngLat();
  const from = {
    lng: camera.lng,
    lat: camera.lat,
    altitude: map.transform.getCameraAltitude(),
    bearingDeg: map.getBearing(),
    pitchDeg: map.getPitch(),
    rollDeg: map.getRoll(),
    fovDeg: map.getVerticalFieldOfView(),
  };
  // the short way round
  const turnDeg =
    ((((to.bearingDeg - from.bearingDeg) % 360) + 540) % 360) - 180;
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

  let finish: () => void = () => undefined;
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const handle = tween({
    from: 0,
    to: 1,
    durationMs,
    easing,
    onUpdate: (k) => {
      setFov(map, lerp(from.fovDeg, to.fovDeg, k));
      map.jumpTo(
        cameraOptionsForPose(
          map,
          [lerp(from.lng, to.lngLat[0], k), lerp(from.lat, to.lngLat[1], k)],
          lerp(from.altitude, to.altitude, k),
          from.bearingDeg + turnDeg * k,
          lerp(from.pitchDeg, to.pitchDeg, k),
          lerp(from.rollDeg, to.rollDeg, k)
        ),
        { obliqueFov: true }
      );
    },
    onComplete: () => finish(),
  });
  return {
    done,
    cancel: () => {
      handle.cancel();
      finish();
    },
  };
};

const angleDifferenceDeg = (a: number, b: number): number => {
  const diff = Math.abs(((a - b) % 360) + 360) % 360;
  return diff > 180 ? 360 - diff : diff;
};

/** how far the camera is from where it should stand, metres */
const cameraErrorM = (
  map: MaplibreMap,
  pose: ObliquePose,
  altitude: number
): number => {
  const camera = map.transform.getCameraLngLat();
  return Math.hypot(
    groundDistanceM(camera, { lng: pose.longitude, lat: pose.latitude }),
    map.transform.getCameraAltitude() - altitude
  );
};

/** whether the camera stands at the pose and looks its way, roll aside */
const isAtPose = (
  map: MaplibreMap,
  pose: ObliquePose,
  altitude: number
): boolean =>
  cameraErrorM(map, pose, altitude) < CAMERA_TOLERANCE_M &&
  angleDifferenceDeg(map.getBearing(), pose.bearingDeg) < ANGLE_TOLERANCE_DEG &&
  Math.abs(map.getPitch() - pose.pitchDeg) < ANGLE_TOLERANCE_DEG;

const NO_FLIGHT: CameraFlight = {
  done: Promise.resolve(),
  cancel: () => undefined,
};

/**
 * Fly the camera to a pose. `dynamicDuration` derives the duration from the
 * distance, capped at the animation's own; a sibling hop is short, a flight
 * across town is not. `fovDeg` is the field of view to land at, eased along
 * with the flight; without it the current one is kept. `roll` turns the
 * camera by the pose's roll, so the photo can be shown square to the
 * window; without it the camera lands level.
 *
 * A camera already at the pose jumps instead: an ease to where it stands
 * fires no `moveend`, and the wait for it would hold the preview back.
 */
export const flyToPose = (
  map: MaplibreMap,
  pose: ObliquePose,
  altitude: number,
  animation: AnimationConfig | undefined,
  {
    dynamicDuration = true,
    fovDeg,
    roll = false,
  }: { dynamicDuration?: boolean; fovDeg?: number; roll?: boolean } = {}
): CameraFlight => {
  // The roll has to be passed even when the map stays level: MapLibre 5.18
  // hands it back as given, `undefined` included, and `jumpTo` and `easeTo`
  // turn that into a NaN roll. The camera's matrices then cannot be
  // inverted, the move throws, and the requested camera state it leaves
  // behind fails every move after it.
  const rollDeg = roll ? CAMERA_ROLL_SIGN * pose.rollDeg : 0;
  const cameraOptions = () =>
    cameraOptionsForPose(
      map,
      [pose.longitude, pose.latitude],
      altitude,
      pose.bearingDeg,
      pose.pitchDeg,
      rollDeg
    );

  const maxDuration = animation?.duration ?? 2000;
  const duration = dynamicDuration
    ? dynamicDurationMs(cameraErrorM(map, pose, altitude), maxDuration)
    : maxDuration;
  const easing = animation?.easingFunction ?? Easing.LINEAR_NONE;

  // a panned preview's lens shift would move where the pose lands
  resetPreviewPan(map);
  map.setCenterClampedToGround(false);
  // a level or upward photo needs a tilt beyond the free maximum, or the
  // clamped pitch moves the camera off the pose
  allowPitch(map, pose.pitchDeg);

  // the zoom that puts the camera on the pose depends on the fov, so the
  // target is solved at the fov the flight lands at
  const startFov = map.getVerticalFieldOfView();
  const endFov = fovDeg ?? startFov;
  if (isAtPose(map, pose, altitude)) {
    setFov(map, endFov);
    map.jumpTo(cameraOptions(), { obliqueFov: true });
    return NO_FLIGHT;
  }
  if (Math.cos(degToRad(pose.pitchDeg)) <= LEVEL_DOWNWARD) {
    return flyCameraPath(
      map,
      {
        lngLat: [pose.longitude, pose.latitude],
        altitude,
        bearingDeg: pose.bearingDeg,
        pitchDeg: pose.pitchDeg,
        rollDeg,
        fovDeg: endFov,
      },
      duration,
      easing
    );
  }
  const changesFov = Math.abs(endFov - startFov) > 1e-3;
  let target = cameraOptions();
  if (changesFov) {
    setFov(map, endFov);
    target = cameraOptions();
    setFov(map, startFov);
  }
  map.easeTo({ ...target, duration, easing, essential: true });
  const fovTween = changesFov
    ? tweenFovWithEase(map, startFov, endFov, duration, easing)
    : null;

  const done = whenMoveEnds(map, duration).then(() => {
    if (fovTween) {
      fovTween.cancel();
      setFov(map, endFov);
    }
    // an ease the user interrupted, or one the terrain moved under, lands
    // off the pose; a jump from where the camera is now settles it
    for (let attempt = 0; attempt < MAX_CORRECTIONS; attempt++) {
      const rollOk = Math.abs(map.getRoll() - rollDeg) < ANGLE_TOLERANCE_DEG;
      if (rollOk && isAtPose(map, pose, altitude)) break;
      map.jumpTo(cameraOptions(), { obliqueFov: true });
    }
  });

  return {
    done,
    cancel: () => {
      fovTween?.cancel();
      map.stop();
    },
  };
};

/**
 * Ease to a saved view, whole or in part: after the preview only the field
 * of view, so the camera stays where it is; after a hop without preview the
 * tilt and the field of view, so the camera stays over the new image.
 */
export const settleToView = (
  map: MaplibreMap,
  view: Partial<CameraView>,
  durationMs = 300
): CameraFlight => {
  const { fovDeg, ...camera } = view;
  const startFov = map.getVerticalFieldOfView();
  map.easeTo({
    ...camera,
    duration: durationMs,
    easing: Easing.QUADRATIC_IN_OUT,
    essential: true,
  });
  const fovTween =
    fovDeg !== undefined && Math.abs(startFov - fovDeg) > 1e-3
      ? tweenFovWithEase(
          map,
          startFov,
          fovDeg,
          durationMs,
          Easing.QUADRATIC_IN_OUT
        )
      : null;
  return {
    done: whenMoveEnds(map, durationMs).then(() => {
      if (!fovTween || fovDeg === undefined) return;
      fovTween.cancel();
      setFov(map, fovDeg);
    }),
    cancel: () => {
      fovTween?.cancel();
      map.stop();
    },
  };
};

/** the sector's strip heading in radians, for a search in that direction */
export const stripHeadingRad = (
  direction: number,
  headingOffsetDeg: number
): number => direction * (Math.PI / 2) + degToRad(headingOffsetDeg);
