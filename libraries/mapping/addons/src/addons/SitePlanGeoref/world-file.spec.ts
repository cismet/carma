import { expect, it } from "vitest";
import { planToUtm, recenterPlan, type PlanPlacement } from "./placement";
import { worldFile, worldFileName } from "./world-file";

const placement: PlanPlacement = {
  center: [370000, 5676000],
  metersPerPixel: 0.5,
  rotation: 0,
};
const whole = { x: 0, y: 0, width: 400, height: 200 };

const numbersOf = (text: string) => text.trimEnd().split("\n").map(Number);

const expectNumbers = (actual: number[], expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 6));
};

it("names the file after the image's extension", () => {
  expect(worldFileName("Plan 1.2.jpg")).toBe("Plan 1.2.jgw");
  expect(worldFileName("plan.JPEG")).toBe("plan.jgw");
  expect(worldFileName("plan.tif")).toBe("plan.tfw");
  expect(worldFileName("plan.tiff")).toBe("plan.tfw");
  expect(worldFileName("plan.png")).toBe("plan.pgw");
});

it("starts at the middle of the top left pixel", () => {
  expectNumbers(
    numbersOf(worldFile(placement, whole)),
    [0.5, 0, 0, -0.5, 369900.25, 5676049.75]
  );
});

it("turns clockwise: at 90 degrees the top edge runs south", () => {
  expectNumbers(
    numbersOf(worldFile({ ...placement, rotation: 90 }, whole)),
    [0, -0.5, -0.5, 0, 370049.75, 5676099.75]
  );
});

it("gives the same file for the marked part and the whole scan", () => {
  const turned = { ...placement, rotation: 30 };
  const part = { x: 100, y: 20, width: 120, height: 80 };
  // from the middle of the scan to the middle of the part
  const partPlacement = recenterPlan(turned, { x: -40, y: -40 });
  expectNumbers(
    numbersOf(worldFile(partPlacement, part)),
    numbersOf(worldFile(turned, whole))
  );
});

it("puts a pixel where the map shows it", () => {
  const turned = { ...placement, rotation: 30 };
  const [a, d, b, e, c, f] = numbersOf(worldFile(turned, whole));
  const [column, row] = [320, 45];
  const [east, north] = planToUtm(turned, {
    x: column + 0.5 - whole.width / 2,
    y: row + 0.5 - whole.height / 2,
  });
  expect(a * column + b * row + c).toBeCloseTo(east, 5);
  expect(d * column + e * row + f).toBeCloseTo(north, 5);
});
