import { describe, expect, it } from "vitest";
import type { Point } from "./crop-rect";
import { nearestCrossing } from "./scan-snap";

const SIDE = 90;
type Segment = [Point, Point];

const distanceTo = (p: Point, [a, b]: Segment): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx ** 2 + dy ** 2);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

/** the same noise in every run */
const randomOf = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647 - 0.5;
};

/** a noisy scan of dark shapes, given by the distance from their middle line */
const scan = (
  distance: (p: Point) => number,
  { lineWidth = 3, ink = 60, noise = 24 } = {}
) => {
  const random = randomOf(42);
  const data = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const gap = distance({ x: x + 0.5, y: y + 0.5 }) - lineWidth / 2;
      const covered = Math.min(1, Math.max(0, 0.5 - gap));
      const value = 235 - covered * (235 - ink) + random() * noise;
      data.set([value, value, value, 255], 4 * (y * SIDE + x));
    }
  }
  return { data, width: SIDE, height: SIDE };
};

const lines =
  (...segments: Segment[]) =>
  (p: Point) =>
    Math.min(...segments.map((segment) => distanceTo(p, segment)));

const corner = { x: 44.3, y: 46.8 };
/** a line from the corner, `degrees` clockwise from the right */
const ray = (degrees: number, length = 200): Segment => {
  const angle = (degrees * Math.PI) / 180;
  return [
    corner,
    {
      x: corner.x + length * Math.cos(angle),
      y: corner.y + length * Math.sin(angle),
    },
  ];
};

const near = { x: 52, y: 40 };
const missedBy = (found: Point | null, wanted = corner) =>
  found ? Math.hypot(found.x - wanted.x, found.y - wanted.y) : Infinity;

describe("nearestCrossing", () => {
  it.each([
    ["crossing", [10, 100, 190, 280]],
    ["slanted crossing", [0, 50, 180, 230]],
    ["corner", [20, 110]],
    ["wide corner", [0, 125]],
    ["branch", [15, 195, 105]],
  ])("finds the middle of the lines of a %s", (_, directions) => {
    const shape = lines(...directions.map((degrees) => ray(degrees)));
    expect(missedBy(nearestCrossing(scan(shape), near, 20))).toBeLessThan(0.7);
    const thick = scan(shape, { lineWidth: 4 });
    expect(missedBy(nearestCrossing(thick, near, 20))).toBeLessThan(1);
    const faint = scan(shape, { ink: 160 });
    expect(missedBy(nearestCrossing(faint, near, 20))).toBeLessThan(0.7);
  });

  it("finds nothing on a straight line, on empty paper or out of reach", () => {
    const line = scan(lines(ray(25), ray(205)));
    expect(nearestCrossing(line, near, 20)).toBeNull();
    expect(
      nearestCrossing(
        scan(() => 100),
        near,
        20
      )
    ).toBeNull();
    const crossing = scan(lines(ray(20), ray(110)));
    expect(nearestCrossing(crossing, { x: 70, y: 20 }, 20)).toBeNull();
  });

  it("does not take a line cut off by the rim for a corner", () => {
    const line = scan(lines(ray(25), ray(205)));
    expect(nearestCrossing(line, { x: 88, y: 67 }, 20)).toBeNull();
  });

  it("takes the nearest of several", () => {
    const other = { x: corner.x + 25, y: corner.y };
    const shape = lines(ray(0), ray(180), ray(90), ray(270), [
      { x: other.x, y: -100 },
      { x: other.x, y: 200 },
    ]);
    const pixels = scan(shape);
    expect(missedBy(nearestCrossing(pixels, near, 30))).toBeLessThan(0.7);
    const right = nearestCrossing(pixels, { x: 62, y: 42 }, 30);
    expect(missedBy(right, other)).toBeLessThan(0.7);
  });
});
