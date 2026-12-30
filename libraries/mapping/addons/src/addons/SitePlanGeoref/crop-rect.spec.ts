import { describe, expect, it } from "vitest";
import { dragRect, fullRect, isFullRect, turnRect } from "./crop-rect";

const image = { width: 1000, height: 600 };
const rect = { x: 100, y: 100, width: 200, height: 100 };
const origin = { x: 0, y: 0 };

describe("dragRect", () => {
  it("draws a new rectangle in any direction", () => {
    expect(
      dragRect(rect, "draw", { x: 500, y: 400 }, { x: 300, y: 250 }, image)
    ).toEqual({ x: 300, y: 250, width: 200, height: 150 });
  });

  it("keeps a drawn rectangle inside the image", () => {
    expect(
      dragRect(rect, "draw", { x: 900, y: 500 }, { x: 2000, y: -50 }, image)
    ).toEqual({ x: 900, y: 0, width: 100, height: 500 });
  });

  it("moves without changing the size, up to the image's edge", () => {
    expect(
      dragRect(rect, "move", origin, { x: 5000, y: -5000 }, image)
    ).toEqual({ x: 800, y: 0, width: 200, height: 100 });
  });

  it("resizes only the sides the handle belongs to", () => {
    expect(dragRect(rect, "e", origin, { x: 50, y: 70 }, image)).toEqual({
      ...rect,
      width: 250,
    });
    expect(dragRect(rect, "nw", origin, { x: -20, y: 30 }, image)).toEqual({
      x: 80,
      y: 130,
      width: 220,
      height: 70,
    });
  });

  it("flips when a side is dragged past its opposite", () => {
    expect(dragRect(rect, "w", origin, { x: 300, y: 0 }, image)).toEqual({
      ...rect,
      x: 300,
      width: 100,
    });
  });

  it("ignores a click and a rectangle squeezed to nothing", () => {
    const click = { x: 500, y: 500 };
    expect(dragRect(rect, "draw", click, click, image)).toBe(rect);
    expect(dragRect(rect, "e", origin, { x: -198, y: 0 }, image)).toBe(rect);
  });
});

describe("turnRect", () => {
  it("turns clockwise: the top left corner ends up at the top right", () => {
    const corner = { x: 0, y: 0, width: 200, height: 100 };
    expect(turnRect(corner, image, 1)).toEqual({
      x: 500,
      y: 0,
      width: 100,
      height: 200,
    });
  });

  it("is undone by the turns missing to a full one", () => {
    for (const turns of [0, 1, 2, 3]) {
      const turnedImage = turnRect(fullRect(image), image, turns);
      expect(
        turnRect(turnRect(rect, image, turns), turnedImage, (4 - turns) % 4)
      ).toEqual(rect);
    }
  });
});

it("knows the whole image", () => {
  expect(isFullRect(fullRect(image), image)).toBe(true);
  expect(isFullRect(rect, image)).toBe(false);
});
