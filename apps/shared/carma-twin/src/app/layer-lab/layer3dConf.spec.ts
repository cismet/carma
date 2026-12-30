import { describe, expect, it } from "vitest";

import {
  DEFAULT_COLOUR,
  DEFAULT_GLASS,
  readLayerPolygonPresentation,
  readPolygonPresentation,
  readPointPresentation,
} from "./layer3dConf";

describe("readPolygonPresentation", () => {
  it("colours the mesh and leaves LoD2 on the ground without a config", () => {
    expect(readPolygonPresentation(undefined, "mesh")).toEqual({
      mode: "colour",
      colour: DEFAULT_COLOUR.mesh,
      glass: DEFAULT_GLASS,
    });
    expect(readPolygonPresentation({ tools: [] }, "lod2").mode).toBe("ground");
  });

  it("takes one mode for both views or one per view", () => {
    const glass = { "3d": { polygons: { mode: "glass" } } };
    expect(readPolygonPresentation(glass, "mesh").mode).toBe("glass");
    expect(readPolygonPresentation(glass, "lod2").mode).toBe("glass");
    const split = { "3d": { polygons: { mode: { lod2: "colour" } } } };
    expect(readPolygonPresentation(split, "mesh").mode).toBe("colour");
    expect(readPolygonPresentation(split, "lod2").mode).toBe("colour");
    const off = { "3d": { polygons: { mode: { mesh: "off" } } } };
    expect(readPolygonPresentation(off, "mesh").mode).toBe("ground");
  });

  it("merges colour and glass settings key by key and clamps them", () => {
    const conf = {
      "3d": {
        polygons: {
          colour: { lod2: { shading: 2 } },
          glass: {
            heightMode: "flat",
            lid: 0.8,
            offset: -50,
            greyInside: true,
          },
        },
      },
    };
    expect(readPolygonPresentation(conf, "lod2").colour).toEqual({
      shading: 1,
      monochrome: false,
    });
    expect(readPolygonPresentation(conf, "mesh").glass).toEqual({
      ...DEFAULT_GLASS,
      heightMode: "flat",
      roof: 0.8,
      offset: -30,
      grey: true,
    });
  });

  it.each([
    [undefined, 0.25, 0.25],
    [0, 0, 0],
    [1, 1, 1],
    [0.7, 0.7, 0.7],
    [{ mesh: 0.4, lod2: 0.8 }, 0.4, 0.8],
    [{ lod2: 0 }, 0.25, 0],
    [{ mesh: 1, lod2: "opaque" }, 1, 0.25],
    [{ mesh: -1, lod2: 2 }, 0, 1],
  ])("resolves glass opacity %j by view", (opacity, mesh, lod2) => {
    const conf = { "3d": { polygons: { mode: "glass", glass: { opacity } } } };
    expect(readPolygonPresentation(conf, "mesh").glass.opacity).toBe(mesh);
    expect(readPolygonPresentation(conf, "lod2").glass.opacity).toBe(lod2);
  });

  it("ignores unknown modes and wrong types", () => {
    const conf = {
      "3d": { polygons: { mode: "pink", glass: { height: "high" } } },
    };
    const result = readPolygonPresentation(conf, "mesh");
    expect(result.mode).toBe("colour");
    expect(result.glass.height).toBe(DEFAULT_GLASS.height);
  });
});

describe("readPointPresentation", () => {
  it.each(["mesh", "lod2"] as const)(
    "uses a roof-relative street sign in %s",
    (base) => {
      expect(readPointPresentation(undefined, base)).toEqual({
        form: "bubble",
        heightMode: "roof",
        lift: 10,
        height: 30,
        labels: "auto",
        occlusion: "hidden",
      });
    }
  );
  it.each(["mesh", "lod2"] as const)(
    "applies a shared cube mode and explicit ghost occlusion in %s",
    (base) => {
      const conf = { "3d": { points: { mode: "cube", occlusion: "ghost" } } };
      expect(readPointPresentation(conf, base)).toMatchObject({
        form: "cube",
        occlusion: "ghost",
      });
    }
  );
  it("chooses each view independently, including leaving the icons on the map", () => {
    const conf = {
      "3d": { points: { mode: { mesh: "cube", lod2: "ground" } } },
    };
    expect(readPointPresentation(conf, "mesh")?.form).toBe("cube");
    expect(readPointPresentation(conf, "lod2")).toBeNull();
  });
  it("keeps a raised original icon distinct from ground mode and bounds heights", () => {
    const conf = {
      "3d": {
        points: {
          mode: "original",
          heightMode: "fixed",
          height: 500,
          lift: -1,
          labels: "off",
          occlusion: "front",
        },
      },
    };
    expect(readPointPresentation(conf, "mesh")).toEqual({
      form: "none",
      heightMode: "fixed",
      height: 100,
      lift: 0,
      labels: "off",
      occlusion: "front",
    });
  });
  it("uses the street sign for an explicit sign or an invalid mode", () => {
    const conf = { "3d": { points: { mode: { mesh: "sign", lod2: 99 } } } };
    expect(readPointPresentation(conf, "mesh")?.form).toBe("bubble");
    expect(readPointPresentation(conf, "lod2")?.form).toBe("bubble");
  });
});

describe("readLayerPolygonPresentation", () => {
  const colourConf = { "3d": { polygons: { mode: { lod2: "colour" } } } };

  it("follows the visitor's choice over LoD2, else the style", () => {
    const mode = (layer: { conf?: unknown; coloursBuildings?: boolean }) =>
      readLayerPolygonPresentation(layer, "lod2").mode;
    expect(mode({})).toBe("ground");
    expect(mode({ coloursBuildings: true })).toBe("colour");
    expect(mode({ conf: colourConf })).toBe("colour");
    expect(mode({ conf: colourConf, coloursBuildings: false })).toBe("ground");
  });

  it("leaves the mesh and glass bodies alone", () => {
    expect(
      readLayerPolygonPresentation({ coloursBuildings: false }, "mesh").mode
    ).toBe("colour");
    const conf = { "3d": { polygons: { mode: "glass" } } };
    expect(
      readLayerPolygonPresentation({ conf, coloursBuildings: true }, "lod2")
        .mode
    ).toBe("glass");
  });
});
