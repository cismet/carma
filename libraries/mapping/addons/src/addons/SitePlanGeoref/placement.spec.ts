import { describe, expect, it } from "vitest";
import {
  contains,
  cornersOf,
  metersPerScannedPixel,
  movePlan,
  planToUtm,
  rotatePlan,
  scalePlan,
  toLngLat,
  toUtm,
  utmToPlan,
  type PlanPlacement,
  type UtmPoint,
} from "./placement";

const size = { width: 400, height: 200 };
const placement: PlanPlacement = {
  center: [370000, 5676000],
  metersPerPixel: 0.5,
  rotation: 0,
};
const turned = { ...placement, rotation: 30 };

const expectPoint = (actual: UtmPoint, expected: UtmPoint) => {
  expect(actual[0]).toBeCloseTo(expected[0], 4);
  expect(actual[1]).toBeCloseTo(expected[1], 4);
};

it("knows the ground size of a pixel at 200 dpi and 1:500", () => {
  expect(metersPerScannedPixel(200, 500)).toBeCloseTo(0.0635);
});

it("goes to WGS84 and back", () => {
  const [lng, lat] = toLngLat(placement.center);
  expect(lng).toBeCloseTo(7.14, 1);
  expect(lat).toBeCloseTo(51.22, 1);
  expectPoint(toUtm({ lng, lat }), placement.center);
});

describe("cornersOf", () => {
  it("starts top left and goes clockwise", () => {
    const corners = cornersOf(placement, size);
    expectPoint(corners[0], [369900, 5676050]);
    expectPoint(corners[1], [370100, 5676050]);
    expectPoint(corners[2], [370100, 5675950]);
    expectPoint(corners[3], [369900, 5675950]);
  });

  it("turns clockwise: at 90 degrees the top left is top right", () => {
    const corners = cornersOf({ ...placement, rotation: 90 }, size);
    expectPoint(corners[0], [370050, 5676100]);
  });
});

it("finds the plan's pixel again on a turned plan", () => {
  const pixel = utmToPlan(turned, planToUtm(turned, { x: 120, y: -70 }));
  expect(pixel.x).toBeCloseTo(120);
  expect(pixel.y).toBeCloseTo(-70);
});

it("knows what lies on a turned plan", () => {
  expect(contains(turned, size, planToUtm(turned, { x: 199, y: 99 }))).toBe(
    true
  );
  expect(contains(turned, size, planToUtm(turned, { x: 199, y: 101 }))).toBe(
    false
  );
});

it("moves by the way of the pointer", () => {
  const moved = movePlan(turned, [1, 1], [11, -4]);
  expect(moved).toEqual({ ...turned, center: [370010, 5675995] });
});

describe("scalePlan", () => {
  it.each([0, 1, 2, 3])("keeps the corner opposite of %i", (index) => {
    const opposite = (index + 2) % 4;
    const before = cornersOf(turned, size);
    const target: UtmPoint = [
      before[opposite][0] + (before[index][0] - before[opposite][0]) * 1.5,
      before[opposite][1] + (before[index][1] - before[opposite][1]) * 1.5,
    ];
    const scaled = scalePlan(turned, size, index, target);
    const after = cornersOf(scaled, size);
    expect(scaled.metersPerPixel).toBeCloseTo(0.75);
    expect(scaled.rotation).toBe(30);
    expectPoint(after[opposite], before[opposite]);
    expectPoint(after[index], target);
  });

  it("does not flip when a corner is dragged past the opposite one", () => {
    const { metersPerPixel } = scalePlan(placement, size, 0, [371000, 5675000]);
    expect(metersPerPixel * size.height).toBeCloseTo(1);
  });
});

it("turns the top edge towards the pointer", () => {
  expect(rotatePlan(turned, [370010, 5676000]).rotation).toBeCloseTo(90);
  expect(rotatePlan(turned, [370000, 5676010]).rotation).toBeCloseTo(0);
  expect(rotatePlan(turned, [369990, 5676000]).rotation).toBeCloseTo(-90);
});
