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

/** a plan can not be squeezed to less than this, or it could not be grabbed */
const MIN_SIDE_M = 1;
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
