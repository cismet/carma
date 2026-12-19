import type * as THREE from "three";

/** Crowns at least this wide on screen, in CSS pixels, get their full shape. */
export const FULL_CROWN_MIN_PX = 12;
/** Crowns narrower than this on screen, in CSS pixels, are left out. */
export const CROWN_MIN_PX = 1;

/** The camera a split by on-screen size is made for. */
export interface CrownDetailView {
  /** scene-local metres to clip space */
  projection: THREE.Matrix4;
  /** the map's size in CSS pixels */
  width: number;
  height: number;
}

/** Crowns by their share, as indices into the arrays they were split from. */
export interface CrownSplit {
  near: Int32Array;
  nearCount: number;
  far: Int32Array;
  farCount: number;
}

/**
 * Splits crowns by how wide they are on screen: from `FULL_CROWN_MIN_PX` they
 * are near, below it far, below `CROWN_MIN_PX` in neither. A crown behind the
 * camera counts as far; its shadow can still fall into view.
 *
 * @param spheres crown centre (scene-local metres) and horizontal radius,
 *   four values per crown
 */
export const splitCrownsByWidth = (
  spheres: Float32Array,
  count: number,
  view: CrownDetailView
): CrownSplit => {
  const e = view.projection.elements;
  const halfWidth = view.width / 2;
  const halfHeight = view.height / 2;
  const near = new Int32Array(count);
  const far = new Int32Array(count);
  let nearCount = 0;
  let farCount = 0;
  for (let i = 0; i < count; i++) {
    const x = spheres[i * 4];
    const y = spheres[i * 4 + 1];
    const z = spheres[i * 4 + 2];
    const radius = spheres[i * 4 + 3];
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    if (w <= 1e-9) {
      far[farCount++] = i;
      continue;
    }
    // How fast the projected point moves per metre, the most in any
    // direction: times the radius, how far the crown reaches on screen.
    const ndcX = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w;
    const ndcY = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
    const gx = Math.hypot(e[0] - ndcX * e[3], e[4] - ndcX * e[7], e[8] - ndcX * e[11]);
    const gy = Math.hypot(e[1] - ndcY * e[3], e[5] - ndcY * e[7], e[9] - ndcY * e[11]);
    const widthPx = (2 * radius * Math.max(gx * halfWidth, gy * halfHeight)) / w;
    if (widthPx >= FULL_CROWN_MIN_PX) near[nearCount++] = i;
    else if (widthPx >= CROWN_MIN_PX) far[farCount++] = i;
  }
  return { near, nearCount, far, farCount };
};

/** Whether a split puts the same crowns in the same order as before. */
export const sameCrownSplit = (a: CrownSplit, b: CrownSplit): boolean =>
  a.nearCount === b.nearCount &&
  a.farCount === b.farCount &&
  a.near.subarray(0, a.nearCount).every((v, k) => v === b.near[k]) &&
  a.far.subarray(0, a.farCount).every((v, k) => v === b.far[k]);
