import { describe, expect, it } from "vitest";

import { createSteadyCheck, frameDifference } from "./frame-compare";

const frame = (...pixels: [number, number, number][]) =>
  new Uint8ClampedArray(pixels.flatMap((pixel) => [...pixel, 255]));

describe("frameDifference", () => {
  it("is the share of pixels that changed visibly", () => {
    const before = frame([0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]);
    const after = frame([0, 0, 0], [255, 0, 0], [0, 0, 0], [0, 0, 0]);
    expect(frameDifference(before, after)).toBe(0.25);
  });

  it("ignores what compression changes", () => {
    expect(frameDifference(frame([100, 100, 100]), frame([110, 95, 104]))).toBe(
      0
    );
  });

  it("counts frames of another size as different", () => {
    expect(frameDifference(frame([0, 0, 0]), frame([0, 0, 0], [0, 0, 0]))).toBe(
      1
    );
  });
});

describe("createSteadyCheck", () => {
  const view = (changed: number) =>
    new Uint8ClampedArray(4000).fill(255, 0, changed * 4);

  it("waits until the frames have looked the same for long enough", () => {
    const steady = createSteadyCheck(800);
    expect(steady.isSteady(view(0), 0)).toBe(false);
    expect(steady.isSteady(view(500), 500)).toBe(false);
    expect(steady.isSteady(view(500), 1000)).toBe(false);
    expect(steady.isSteady(view(500), 1300)).toBe(true);
  });

  it("does not mind something small that moves", () => {
    const steady = createSteadyCheck(800);
    steady.isSteady(view(0), 0);
    expect(steady.isSteady(view(3), 900)).toBe(true);
  });

  it("notices a view that builds up slowly", () => {
    const steady = createSteadyCheck(800);
    for (let step = 0; step < 20; step++)
      expect(steady.isSteady(view(step * 3), step * 390)).toBe(false);
  });
});
