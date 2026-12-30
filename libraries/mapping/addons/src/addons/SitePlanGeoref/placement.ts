import { getFromUTM32ToWGS84, getFromWGS84ToUTM32 } from "@carma-geo/proj";
import type { Point, Size } from "./crop-rect";

type LngLat = [number, number];
/** easting and northing in EPSG:25832, the system of ALKIS */
export type UtmPoint = [number, number];

/** where the marked part of a plan lies; everything drawn is derived from it */
export type PlanPlacement = {
  /** the middle of the marked part */
  center: UtmPoint;
  /** per pixel of the original image */
  metersPerPixel: number;
  /** clockwise from grid north, in degrees */
  rotation: number;
};

/** the same spot on the plan and on the ground */
export type ControlPoint = {
  /** in image pixels from the middle of the plan, y pointing down */
  plan: Point;
  ground: UtmPoint;
};

/** a plan can not be squeezed to less than this, or it could not be grabbed */
const MIN_SIDE_M = 1;
/** control points closer than this turn a slip of the mouse into a wild scale */
const MIN_SPREAD_M = 1;
const METERS_PER_INCH = 0.0254;

export const toUtm = (lngLat: { lng: number; lat: number }): UtmPoint =>
  getFromWGS84ToUTM32([lngLat.lng, lngLat.lat] as unknown as Parameters<
    typeof getFromWGS84ToUTM32
  >[0]) as UtmPoint;

export const toLngLat = (point: UtmPoint): LngLat =>
  getFromUTM32ToWGS84(point) as unknown as LngLat;

/** the ground size of a scanned pixel, from the scale printed on the plan */
export const metersPerScannedPixel = (dpi: number, scale: number): number =>
  (METERS_PER_INCH / dpi) * scale;

/** the reverse of `metersPerScannedPixel`: 500 for a plan that lies at 1:500 */
export const printedScale = (dpi: number, metersPerPixel: number): number =>
  (metersPerPixel * dpi) / METERS_PER_INCH;

/** `offset` in image pixels from the middle of the plan, y pointing down */
export const planToUtm = (
  { center, metersPerPixel, rotation }: PlanPlacement,
  offset: Point
): UtmPoint => {
  const angle = (rotation * Math.PI) / 180;
  const x = offset.x * metersPerPixel;
  const y = offset.y * metersPerPixel;
  return [
    center[0] + x * Math.cos(angle) - y * Math.sin(angle),
    center[1] - x * Math.sin(angle) - y * Math.cos(angle),
  ];
};

/**
 * The same plan on the ground, described from another middle; `offset` leads
 * there from the old one, in image pixels.
 */
export const recenterPlan = (
  placement: PlanPlacement,
  offset: Point
): PlanPlacement => ({ ...placement, center: planToUtm(placement, offset) });

/** the reverse of `planToUtm` */
export const utmToPlan = (
  { center, metersPerPixel, rotation }: PlanPlacement,
  point: UtmPoint
): Point => {
  const angle = (rotation * Math.PI) / 180;
  const east = (point[0] - center[0]) / metersPerPixel;
  const north = (point[1] - center[1]) / metersPerPixel;
  return {
    x: east * Math.cos(angle) - north * Math.sin(angle),
    y: -east * Math.sin(angle) - north * Math.cos(angle),
  };
};

/** clockwise from the plan's top left, the order MapLibre wants */
export const cornersOf = (
  placement: PlanPlacement,
  { width, height }: Size
): [UtmPoint, UtmPoint, UtmPoint, UtmPoint] => {
  const x = width / 2;
  const y = height / 2;
  return [
    planToUtm(placement, { x: -x, y: -y }),
    planToUtm(placement, { x, y: -y }),
    planToUtm(placement, { x, y }),
    planToUtm(placement, { x: -x, y }),
  ];
};

export const contains = (
  placement: PlanPlacement,
  { width, height }: Size,
  point: UtmPoint
): boolean => {
  const { x, y } = utmToPlan(placement, point);
  return Math.abs(x) <= width / 2 && Math.abs(y) <= height / 2;
};

export const movePlan = (
  placement: PlanPlacement,
  from: UtmPoint,
  to: UtmPoint
): PlanPlacement => ({
  ...placement,
  center: [
    placement.center[0] + to[0] - from[0],
    placement.center[1] + to[1] - from[1],
  ],
});

/**
 * Scales so that the corner follows `to` as far as the locked proportions let
 * it; the opposite corner stays where it is.
 */
export const scalePlan = (
  placement: PlanPlacement,
  size: Size,
  cornerIndex: number,
  to: UtmPoint
): PlanPlacement => {
  const corners = cornersOf(placement, size);
  const corner = corners[cornerIndex];
  const fixed = corners[(cornerIndex + 2) % 4];
  const diagonal = [corner[0] - fixed[0], corner[1] - fixed[1]];
  const wanted =
    ((to[0] - fixed[0]) * diagonal[0] + (to[1] - fixed[1]) * diagonal[1]) /
    (diagonal[0] ** 2 + diagonal[1] ** 2);
  const smallest =
    MIN_SIDE_M / (Math.min(size.width, size.height) * placement.metersPerPixel);
  const factor = Math.max(wanted, smallest);
  return {
    ...placement,
    center: [
      fixed[0] + (diagonal[0] * factor) / 2,
      fixed[1] + (diagonal[1] * factor) / 2,
    ],
    metersPerPixel: placement.metersPerPixel * factor,
  };
};

/** scales around the middle, `fitPlacement` brings a control point back */
export const resizePlan = (
  placement: PlanPlacement,
  { width, height }: Size,
  factor: number
): PlanPlacement => ({
  ...placement,
  metersPerPixel: Math.max(
    placement.metersPerPixel * factor,
    MIN_SIDE_M / Math.min(width, height)
  ),
});

/** how far off the ground point the plan shows it, in metres */
export const errorAt = (
  placement: PlanPlacement,
  { plan, ground }: ControlPoint
): number => {
  const [east, north] = planToUtm(placement, plan);
  return Math.hypot(east - ground[0], north - ground[1]);
};

const mean = (values: number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * The placement that brings the points together: one only moves the plan, from
 * two on it is the least squares fit of position, scale and rotation. Null when
 * the points lie too close together to give a scale and a rotation.
 */
export const fitPlacement = (
  placement: PlanPlacement,
  points: ControlPoint[]
): PlanPlacement | null => {
  if (points.length === 0) {
    return placement;
  }
  const middle = {
    x: mean(points.map(({ plan }) => plan.x)),
    y: mean(points.map(({ plan }) => plan.y)),
  };
  const groundMiddle: UtmPoint = [
    mean(points.map(({ ground }) => ground[0])),
    mean(points.map(({ ground }) => ground[1])),
  ];

  let turned = placement;
  if (points.length > 1) {
    let along = 0;
    let across = 0;
    let planSpread = 0;
    let groundSpread = 0;
    for (const { plan, ground } of points) {
      const x = plan.x - middle.x;
      const y = plan.y - middle.y;
      const east = ground[0] - groundMiddle[0];
      const north = ground[1] - groundMiddle[1];
      along += x * east - y * north;
      across += -y * east - x * north;
      planSpread += x ** 2 + y ** 2;
      groundSpread += east ** 2 + north ** 2;
    }
    if (
      Math.sqrt(planSpread) * placement.metersPerPixel < MIN_SPREAD_M ||
      Math.sqrt(groundSpread) < MIN_SPREAD_M
    ) {
      return null;
    }
    turned = {
      ...placement,
      metersPerPixel: Math.hypot(along, across) / planSpread,
      rotation: (Math.atan2(across, along) * 180) / Math.PI,
    };
  }
  return movePlan(turned, planToUtm(turned, middle), groundMiddle);
};

/** turns the plan around its middle until its top edge faces `to` */
export const rotatePlan = (
  placement: PlanPlacement,
  to: UtmPoint
): PlanPlacement => ({
  ...placement,
  rotation:
    (Math.atan2(to[0] - placement.center[0], to[1] - placement.center[1]) *
      180) /
    Math.PI,
});
