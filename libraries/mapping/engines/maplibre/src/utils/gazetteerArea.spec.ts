import { afterEach, describe, expect, it, vi } from "vitest";

import { drawGazetteerArea } from "./gazetteerArea";

const square = (a: number, b: number) => [
  [a, a],
  [b, a],
  [b, b],
  [a, b],
  [a, a],
];

describe("Gazetteer area mask", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps holes in their polygon and projects all parts with north up", () => {
    const context = {
      beginPath: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
    };
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context }),
    });
    const result = drawGazetteerArea({
      type: "MultiPolygon",
      coordinates: [[square(0, 60), square(10, 20)], [square(80, 100)]],
    });
    expect(context.beginPath).toHaveBeenCalledTimes(2);
    expect(context.closePath).toHaveBeenCalledTimes(3);
    expect(context.fill.mock.calls).toEqual([["evenodd"], ["evenodd"]]);
    const [west, south] = context.lineTo.mock.calls[0];
    const [east, north] = context.lineTo.mock.calls[12];
    expect(west).toBeGreaterThan(0);
    expect(north).toBeGreaterThan(0);
    expect(east).toBeGreaterThan(west);
    expect(south).toBeGreaterThan(north);
    expect(result).not.toBeNull();
    if (!result) return;
    const {
      canvas,
      extent: [left, top, right, bottom],
    } = result;
    expect(east).toBeLessThan(canvas.width);
    expect(south).toBeLessThan(canvas.height);
    expect(left + (west / canvas.width) * (right - left)).toBeCloseTo(0.5, 12);
    expect(top + (south / canvas.height) * (bottom - top)).toBeCloseTo(0.5, 12);
  });

  it("skips empty and zero-sized results", () => {
    expect(
      drawGazetteerArea({ type: "MultiPolygon", coordinates: [] })
    ).toBeNull();
    expect(
      drawGazetteerArea({ type: "Polygon", coordinates: [square(1, 1)] })
    ).toBeNull();
  });
});
