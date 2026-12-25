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
/** the furthest a ray may meet the ground, and the radius of the closing arc */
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
/** the arc that closes the ring at the range, one point per this many degrees */
const ARC_STEP_DEG = 5;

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

  const rayAt = (u: number, v: number): Vector3Arr => {
    const x = (u - cx) / focalPx;
    const y = (v - cy) / focalPx;
    return normalize([
      forward[0] + right[0] * x - up[0] * y,
      forward[1] + right[1] * x - up[1] * y,
      forward[2] + right[2] * x - up[2] * y,
    ]);
  };

  /**
   * Where a ray meets the ground within the range, as east/north metres
   * from the camera; "miss" when it does not, null when no terrain is known
   */
  const groundHit = (ray: Vector3Arr): [number, number] | "miss" | null => {
    if (ray[2] >= 0) return "miss";
    const rangeAlongRay = range / Math.max(1e-6, Math.hypot(ray[0], ray[1]));
    // above ground at t, or no ground known there
    const above = (t: number): boolean | null => {
      const ground = groundAt(lngLatAt(ray[0] * t, ray[1] * t));
      return ground === null ? null : altitude + ray[2] * t > ground;
    };
    let near = 0;
    let far: number | null = null;
    for (let t = MIN_STEP_M; t <= rangeAlongRay; ) {
      const isAbove = above(t);
      if (isAbove === null) return null;
      if (!isAbove) {
        far = t;
        break;
      }
      near = t;
      t += Math.max(MIN_STEP_M, t * STEP_FRACTION);
    }
    if (far === null) return "miss";
    for (let i = 0; i < BISECTIONS; i++) {
      const mid = (near + far) / 2;
      if (above(mid)) near = mid;
      else far = mid;
    }
    const t = (near + far) / 2;
    return [ray[0] * t, ray[1] * t];
  };

  /**
   * The last point of the photo edge from pixel a to pixel b whose ray still
   * meets the ground, where a's ray does and b's does not
   */
  const lastHit = (
    a: [number, number],
    b: [number, number],
    hitA: [number, number]
  ): [number, number] | null => {
    let lo = 0;
    let hi = 1;
    let best = hitA;
    for (let i = 0; i < BISECTIONS; i++) {
      const mid = (lo + hi) / 2;
      const hit = groundHit(
        rayAt(a[0] + (b[0] - a[0]) * mid, a[1] + (b[1] - a[1]) * mid)
      );
      if (hit === null) return null;
      if (hit === "miss") hi = mid;
      else {
        lo = mid;
        best = hit;
      }
    }
    return best;
  };

  const pixels = edgePixels(widthPx, heightPx);
  const hits: ([number, number] | "miss")[] = [];
  for (const [u, v] of pixels) {
    const hit = groundHit(rayAt(u, v));
    if (hit === null) return null;
    hits.push(hit);
  }
  const first = hits.findIndex((hit) => hit !== "miss");
  if (first < 0) return null;

  // Walk the edge from a pixel that meets the ground. Rays that miss it
  // (sky, or ground beyond the range) add no points of their own: where the
  // edge leaves the ground and where it comes back, the two crossings are
  // joined by an arc at the range. Rays above the horizon outside the
  // photo's ground part would otherwise run along that arc and back, and
  // the fill would overlap itself.
  const points: [number, number][] = [];
  const n = pixels.length;
  let leftAt: [number, number] | null = null;
  for (let k = 0; k <= n; k++) {
    const i = (first + k) % n;
    const prev = (first + k - 1 + n) % n;
    const hit = hits[i];
    if (hit === "miss") {
      if (k > 0 && hits[prev] !== "miss") {
        const exit = lastHit(
          pixels[prev],
          pixels[i],
          hits[prev] as [number, number]
        );
        if (exit === null) return null;
        points.push(exit);
        leftAt = exit;
      }
      continue;
    }
    if (leftAt) {
      const entry = lastHit(pixels[i], pixels[prev], hit);
      if (entry === null) return null;
      const from = Math.atan2(leftAt[0], leftAt[1]);
      let sweep = Math.atan2(entry[0], entry[1]) - from;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep <= -Math.PI) sweep += 2 * Math.PI;
      const steps = Math.max(
        1,
        Math.ceil(Math.abs(sweep) / degToRad(ARC_STEP_DEG))
      );
      for (let s = 1; s < steps; s++) {
        const azimuth = from + (sweep * s) / steps;
        points.push([range * Math.sin(azimuth), range * Math.cos(azimuth)]);
      }
      points.push(entry);
      leftAt = null;
    }
    if (k < n) points.push(hit);
  }

  const ring: Position[] = points.map(([east, north]) => lngLatAt(east, north));
  if (ring.length < 3) return null;
  ring.push(ring[0]);
  return ring;
};
