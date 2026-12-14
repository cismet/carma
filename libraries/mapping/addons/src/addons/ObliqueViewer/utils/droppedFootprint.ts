import type { Map as MaplibreMap } from "maplibre-gl";
import type { Position } from "geojson";
import type { Vector3Arr } from "@carma-commons/math";

import { degToRad, radToDeg } from "./cameraMath";
import type { DroppedImage } from "./droppedImage";

/**
 * The ground a dropped photo covers: rays from the camera through points
 * along the photo's edges, followed until they go below the terrain. The
 * terrain is what the map has loaded, so this is worked out once the
 * camera has landed on the photo's pose and the tiles around are there.
 */

/** MapLibre's own earth radius */
const EARTH_RADIUS_M = 6371008.8;
/** rays that have not met the ground by then stop there */
const MAX_RANGE_M = 5000;
/**
 * Below that, the range follows the camera's height above the ground: a
 * photo from the street has rays near the horizon that would otherwise run
 * out to the full range and draw a fan across the town
 */
const RANGE_PER_HEIGHT = 40;
const MIN_RANGE_M = 150;
/** points per photo edge */
const POINTS_PER_EDGE = 8;
const BISECTIONS = 10;
/**
 * The step along a ray grows with the distance: 5 % of it, at least this.
 * Every step is a terrain lookup, and a ridge thinner than a step does not
 * change an outline this coarse.
 */
const MIN_STEP_M = 10;
const STEP_FRACTION = 0.05;
/** a ray rising or level is cut at this distance and put on the ground */
const MIN_DOWNWARD = 0.02;

const cross = (a: Vector3Arr, b: Vector3Arr): Vector3Arr => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const normalize = (v: Vector3Arr): Vector3Arr => {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
};

/** the pixels around the photo's edge, clockwise from the top left */
const edgePixels = (width: number, height: number): [number, number][] => {
  const pixels: [number, number][] = [];
  const along = (
    from: [number, number],
    to: [number, number]
  ): [number, number][] =>
    Array.from({ length: POINTS_PER_EDGE }, (_, i) => {
      const t = i / POINTS_PER_EDGE;
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    });
  pixels.push(
    ...along([0, 0], [width, 0]),
    ...along([width, 0], [width, height]),
    ...along([width, height], [0, height]),
    ...along([0, height], [0, 0])
  );
  return pixels;
};

/**
 * The photo's ground ring in lon/lat, closed, or null when the map has no
 * terrain to meet. `altitude` is the camera height in the terrain's frame.
 */
export const computeDroppedFootprint = (
  map: MaplibreMap,
  image: DroppedImage,
  altitude: number
): Position[] | null => {
  const { pose, widthPx, heightPx, scaleFactor, offsets } = image;
  const focalPx = Math.max(widthPx, heightPx) / 2 / scaleFactor;
  const cx = (0.5 - offsets.xOffset) * widthPx;
  const cy = (0.5 - offsets.yOffset) * heightPx;
  const forward = normalize(pose.direction);
  const up = normalize(pose.up);
  const right = normalize(cross(forward, up));

  const cosLat = Math.cos(degToRad(pose.latitude));
  const lngLatAt = (east: number, north: number): [number, number] => [
    pose.longitude + radToDeg(east / (EARTH_RADIUS_M * cosLat)),
    pose.latitude + radToDeg(north / EARTH_RADIUS_M),
  ];

  let lastGround = map.queryTerrainElevation([pose.longitude, pose.latitude]);
  const range =
    lastGround === null || lastGround === undefined
      ? MAX_RANGE_M
      : Math.min(
          MAX_RANGE_M,
          Math.max(MIN_RANGE_M, RANGE_PER_HEIGHT * (altitude - lastGround))
        );
  const groundAt = (lngLat: [number, number]): number | null => {
    const ground = map.queryTerrainElevation(lngLat);
    if (ground !== null && ground !== undefined) lastGround = ground;
    return lastGround ?? null;
  };

  const ring: Position[] = [];
  for (const [u, v] of edgePixels(widthPx, heightPx)) {
    const x = (u - cx) / focalPx;
    const y = (v - cy) / focalPx;
    const ray = normalize([
      forward[0] + right[0] * x - up[0] * y,
      forward[1] + right[1] * x - up[1] * y,
      forward[2] + right[2] * x - up[2] * y,
    ]);
    const pointAt = (t: number): [number, number, number] => {
      const [lng, lat] = lngLatAt(ray[0] * t, ray[1] * t);
      return [lng, lat, altitude + ray[2] * t];
    };
    // above ground at t, or no ground known there
    const above = (t: number): boolean | null => {
      const [lng, lat, z] = pointAt(t);
      const ground = groundAt([lng, lat]);
      return ground === null ? null : z > ground;
    };

    // A ray that does not meet the ground ends at the range measured along
    // the ground, not along the ray: the rays above the horizon then all end
    // on one arc, and an edge of the photo does not run out and back
    const rangeAlongRay = range / Math.max(1e-6, Math.hypot(ray[0], ray[1]));
    if (ray[2] > -MIN_DOWNWARD) {
      const [lng, lat] = pointAt(rangeAlongRay);
      ring.push([lng, lat]);
      continue;
    }
    let near = 0;
    let far: number | null = null;
    for (let t = MIN_STEP_M; t <= range; ) {
      const isAbove = above(t);
      if (isAbove === null) return null;
      if (!isAbove) {
        far = t;
        break;
      }
      near = t;
      t += Math.max(MIN_STEP_M, t * STEP_FRACTION);
    }
    if (far === null) {
      const [lng, lat] = pointAt(rangeAlongRay);
      ring.push([lng, lat]);
      continue;
    }
    for (let i = 0; i < BISECTIONS; i++) {
      const mid = (near + far) / 2;
      if (above(mid)) near = mid;
      else far = mid;
    }
    const [lng, lat] = pointAt((near + far) / 2);
    ring.push([lng, lat]);
  }
  if (ring.length < 3) return null;
  ring.push(ring[0]);
  return ring;
};
