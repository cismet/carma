import { describe, expect, it } from "vitest";
import {
  contains,
  cornersOf,
  errorAt,
  fitPlacement,
  metersPerScannedPixel,
  movePlan,
  planToUtm,
  printedScale,
  recenterPlan,
  resizePlan,
  rotatePlan,
  scalePlan,
  toLngLat,
  toUtm,
  utmToPlan,
  type ControlPoint,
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
  expect(printedScale(200, 0.0635)).toBeCloseTo(500);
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

it("leaves every pixel where it is when the middle changes", () => {
  const recentered = recenterPlan(turned, { x: 50, y: -30 });
  expectPoint(
    planToUtm(recentered, { x: 120 - 50, y: -70 + 30 }),
    planToUtm(turned, { x: 120, y: -70 })
  );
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

describe("resizePlan", () => {
  it("sticks to the only control point once fitted to it", () => {
    const plan = { x: 150, y: -80 };
    const point: ControlPoint = { plan, ground: planToUtm(turned, plan) };
    const resized = fitPlacement(resizePlan(turned, size, 1.5), [point])!;
    expect(resized.metersPerPixel).toBeCloseTo(0.75);
    expect(resized.rotation).toBe(30);
    expect(errorAt(resized, point)).toBeCloseTo(0, 4);
  });

  it("does not shrink the plan to nothing", () => {
    const { metersPerPixel } = resizePlan(placement, size, 0.0001);
    expect(metersPerPixel * size.height).toBeCloseTo(1);
  });
});

describe("fitPlacement", () => {
  const truth: PlanPlacement = {
    center: [370012, 5675991],
    metersPerPixel: 0.0635,
    rotation: -140,
  };
  const pointAt = (x: number, y: number): ControlPoint => ({
    plan: { x, y },
    ground: planToUtm(truth, { x, y }),
  });
  const expectTruth = (fitted: PlanPlacement | null) => {
    expectPoint(fitted!.center, truth.center);
    expect(fitted!.metersPerPixel).toBeCloseTo(truth.metersPerPixel, 6);
    expect(fitted!.rotation).toBeCloseTo(truth.rotation, 4);
  };

  it("leaves the plan alone without points", () => {
    expect(fitPlacement(turned, [])).toEqual(turned);
  });

  it("only moves the plan for one point", () => {
    const point = pointAt(150, -80);
    const fitted = fitPlacement(turned, [point])!;
    expect(fitted.metersPerPixel).toBe(turned.metersPerPixel);
    expect(fitted.rotation).toBe(turned.rotation);
    expect(errorAt(fitted, point)).toBeCloseTo(0, 4);
  });

  it("finds position, scale and rotation from two points", () => {
    expectTruth(fitPlacement(turned, [pointAt(-150, 90), pointAt(180, -20)]));
  });

  it("finds them from more points as well", () => {
    expectTruth(
      fitPlacement(turned, [
        pointAt(-150, 90),
        pointAt(180, -20),
        pointAt(10, 70),
      ])
    );
  });

  it("shows a wrong click by the largest error", () => {
    const points = [
      pointAt(-190, -90),
      pointAt(190, -90),
      pointAt(190, 90),
      pointAt(-190, 90),
      pointAt(0, 0),
    ];
    points[4].ground = [points[4].ground[0] + 5, points[4].ground[1]];
    const fitted = fitPlacement(turned, points)!;
    const errors = points.map((point) => errorAt(fitted, point));
    expect(errors[4]).toBeCloseTo(4);
    expect(Math.max(...errors.slice(0, 4))).toBeCloseTo(1);
  });

  it("refuses points that lie on top of each other", () => {
    const point = pointAt(10, 10);
    expect(fitPlacement(turned, [point, point])).toBeNull();
    expect(
      fitPlacement(turned, [
        point,
        { ...pointAt(90, 90), ground: point.ground },
      ])
    ).toBeNull();
  });
});

it("turns the top edge towards the pointer", () => {
  expect(rotatePlan(turned, [370010, 5676000]).rotation).toBeCloseTo(90);
  expect(rotatePlan(turned, [370000, 5676010]).rotation).toBeCloseTo(0);
  expect(rotatePlan(turned, [369990, 5676000]).rotation).toBeCloseTo(-90);
});
