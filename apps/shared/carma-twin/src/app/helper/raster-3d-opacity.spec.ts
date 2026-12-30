import { describe, expect, it } from "vitest";

import type { Layer, LayerStackEntry } from "@carma-mapping/layers";

import {
  layerOpacityInView,
  RASTER_3D_DEFAULT_OPACITY,
} from "./raster-3d-opacity";

const raster = (overrides: Partial<Layer> = {}): Layer =>
  ({
    id: "raster",
    title: "Raster",
    visible: true,
    layerType: "wmts",
    opacity: 1,
    ...overrides,
  } as unknown as Layer);

describe("layerOpacityInView", () => {
  it("lets the map show through an untouched raster on the 3D map only", () => {
    expect(layerOpacityInView(raster(), true)).toBe(RASTER_3D_DEFAULT_OPACITY);
    expect(layerOpacityInView(raster({ opacity: undefined }), true)).toBe(
      RASTER_3D_DEFAULT_OPACITY
    );
    expect(
      layerOpacityInView(
        raster({ layerType: "wmts-nt" } as Partial<Layer>),
        true
      )
    ).toBe(RASTER_3D_DEFAULT_OPACITY);
    expect(layerOpacityInView(raster(), false)).toBe(1);
  });

  it("keeps what the visitor set, full opacity included", () => {
    expect(
      layerOpacityInView(raster({ opacity: 1, opacitySetByUser: true }), true)
    ).toBe(1);
    expect(layerOpacityInView(raster({ opacity: 0.9 }), true)).toBe(0.9);
    expect(layerOpacityInView(raster({ opacity: 0 }), true)).toBe(0);
  });

  it("leaves vector layers, groups and layers driven by their owner alone", () => {
    const group = {
      type: "group",
      id: "g",
      title: "G",
      visible: true,
      layers: [],
    };
    expect(
      layerOpacityInView(
        raster({ layerType: "vector" } as Partial<Layer>),
        true
      )
    ).toBe(1);
    expect(layerOpacityInView(group as unknown as LayerStackEntry, true)).toBe(
      1
    );
    expect(
      layerOpacityInView(raster({ group: { id: "g", title: "G" } }), true)
    ).toBe(1);
    expect(layerOpacityInView(raster({ skipSelection: true }), true)).toBe(1);
    expect(layerOpacityInView(raster({ opacityTransition: 300 }), true)).toBe(
      1
    );
  });
});
