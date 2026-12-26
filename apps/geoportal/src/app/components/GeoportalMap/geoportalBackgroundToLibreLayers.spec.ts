import { describe, expect, it } from "vitest";

import type { BackgroundLayer } from "@carma-mapping/layers";
import { MapStyleKeys } from "../../constants/MapStyleKeys";

import { geoportalBackgroundToLibreLayers } from "./geoportalBackgroundToLibreLayers";

const background = {
  id: "karte",
  title: "Stadtplan",
  visible: true,
  opacity: 0.8,
  layers: "rvrGrundriss@100|amtlich@90|rvrSchriftNT@100",
} as BackgroundLayer;

describe("Geoportal shaded terrain background composition", () => {
  it("keeps the chosen background and only adjusts a vector style for the drape", () => {
    const layers = geoportalBackgroundToLibreLayers(
      background,
      {
        amtlich: {
          type: "tiles",
          url: "https://example.test/city-map/{z}/{x}/{y}.png",
        },
        rvrGrundriss: {
          type: "wmts",
          url: "https://example.test/opaque-ground-plan",
          layers: "ground-plan",
        },
        rvrSchriftNT: {
          type: "wmts-nt",
          url: "https://example.test/labels",
          layers: "labels",
          transparent: true,
        },
      },
      { shadowTerrainActive: true }
    );

    // The authored background survives: no substituted basemap, so switching
    // to Luftbild or adding 2D layers keeps working while shadows are on.
    expect(layers).toHaveLength(3);
    expect(
      layers.some(
        (layer) => "layers" in layer && layer.layers === "ground-plan"
      )
    ).toBe(true);
    expect(
      layers.some(
        (layer) => "name" in layer && layer.name === "bg-basemap_relief"
      )
    ).toBe(false);
  });

  it.each(["trueOrtho2024Alternative", "trueOrtho2021"])(
    "keeps %s on terrain when switching Karte → Luftbild → Karte",
    (imageryName) => {
      const named = {
        [imageryName]: {
          type: "tiles",
          url: "https://example.test/ortho/{z}/{x}/{y}.jpg",
        },
        amtlich: {
          type: "tiles",
          url: "https://example.test/city-map/{z}/{x}/{y}.png",
        },
      };
      const options = { shadowTerrainActive: true };
      const karte = { ...background, layers: "amtlich@100" };
      const aerial = {
        ...background,
        id: MapStyleKeys.AERIAL,
        layers: `${imageryName}@75`,
      };
      const before = geoportalBackgroundToLibreLayers(karte, named, options);
      const imagery = geoportalBackgroundToLibreLayers(aerial, named, options);
      const after = geoportalBackgroundToLibreLayers(karte, named, options);

      expect(before).toEqual([
        expect.objectContaining({
          type: "tiles",
          name: "amtlich",
          carmaLayerId: "karte",
        }),
      ]);
      expect(imagery).toHaveLength(1);
      expect(imagery[0]).toMatchObject({
        type: "tiles",
        name: imageryName,
        url: named[imageryName].url,
        carmaLayerId: MapStyleKeys.AERIAL,
      });
      expect(imagery[0].opacity).toBeCloseTo(0.6);
      expect(after).toEqual(before);
      expect(
        geoportalBackgroundToLibreLayers(aerial, named, {
          ...options,
          standaloneMeshOnly: true,
        })
      ).toEqual([]);
    }
  );

  it("adjusts a vector background in place while shaded terrain is active", () => {
    const vectorBackground = {
      ...background,
      layers: "basemap_relief@100",
    } as BackgroundLayer;
    const layers = geoportalBackgroundToLibreLayers(
      vectorBackground,
      {
        basemap_relief: {
          type: "vector",
          style: "https://example.test/vector-basemap.json",
        },
      },
      { shadowTerrainActive: true }
    );

    expect(layers).toEqual([
      expect.objectContaining({
        type: "vector",
        name: "bg-basemap_relief",
        style: "https://example.test/vector-basemap.json",
        userStyleTransform: expect.any(Function),
        userStyleTransformKey: "terrain-albedo-v1",
      }),
    ]);
    // Without shaded terrain the same style is requested untouched, so
    // disabling the simulation restores the original appearance.
    const plain = geoportalBackgroundToLibreLayers(vectorBackground, {
      basemap_relief: {
        type: "vector",
        style: "https://example.test/vector-basemap.json",
      },
    });
    expect(plain[0]).not.toHaveProperty("userStyleTransform");
  });

  it("keeps the authored background unchanged without shaded terrain", () => {
    const layers = geoportalBackgroundToLibreLayers(background, {
      amtlich: {
        type: "tiles",
        url: "https://example.test/city-map/{z}/{x}/{y}.png",
      },
      rvrGrundriss: {
        type: "wmts",
        url: "https://example.test/opaque-ground-plan",
        layers: "ground-plan",
      },
      rvrSchriftNT: {
        type: "wmts-nt",
        url: "https://example.test/labels",
        layers: "labels",
        transparent: true,
      },
      basemap_relief: {
        type: "vector",
        style: "https://example.test/vector-basemap.json",
      },
    });

    expect(layers).toHaveLength(3);
    expect(
      layers.some(
        (layer) => "layers" in layer && layer.layers === "ground-plan"
      )
    ).toBe(true);
  });
});
