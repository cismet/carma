import { describe, expect, it } from "vitest";

import { sceneShowThrough, type CoveringRuntime } from "./scene-show-through";

const tileset = (opacity: number, visible = true): CoveringRuntime => ({
  root: { visible },
  getOpacity: () => opacity,
});

describe("sceneShowThrough", () => {
  it("hides covered particles when no runtime reports an opacity", () => {
    expect(sceneShowThrough([])).toBe(0);
    expect(sceneShowThrough([{ root: { visible: true } }])).toBe(0);
  });

  it("lets through what a single translucent tileset lets through", () => {
    expect(sceneShowThrough([tileset(0.05)])).toBeCloseTo(0.95);
    expect(sceneShowThrough([tileset(1)])).toBe(0);
    expect(sceneShowThrough([tileset(0)])).toBe(1);
  });

  it("follows the most opaque tileset", () => {
    expect(sceneShowThrough([tileset(0.05), tileset(0.4)])).toBeCloseTo(0.6);
    expect(sceneShowThrough([tileset(0.05), tileset(1)])).toBe(0);
  });

  it("leaves out hidden tilesets, overlays and runtimes without opacity", () => {
    expect(
      sceneShowThrough([
        tileset(0.2),
        tileset(1, false),
        { root: { visible: true }, renderAsOverlay: true, getOpacity: () => 1 },
        { root: { visible: true } },
      ])
    ).toBeCloseTo(0.8);
  });

  it("keeps the result inside 0..1 for an opacity outside it", () => {
    expect(sceneShowThrough([tileset(1.5)])).toBe(0);
    expect(sceneShowThrough([tileset(-1)])).toBe(1);
  });
});
