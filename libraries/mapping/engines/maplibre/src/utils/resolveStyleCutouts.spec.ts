// @vitest-environment jsdom

import { describe, expect, it } from "vitest";

import { resolveStyleCutouts } from "./resolveStyleCutouts";

const cutoutOf = (cutout: object) => {
  const style = resolveStyleCutouts(
    {
      sources: { area: { type: "geojson", data: "area.geojson" } },
      metadata: { carmaConf: { "3d": { tilesetUrl: "t.json", cutout } } },
    },
    "https://tiles.example/mesh/style.json"
  );
  return (style.metadata.carmaConf["3d"] as { cutout?: unknown }).cutout;
};

describe("resolveStyleCutouts", () => {
  it("reads a source, a url and several urls against the style", () => {
    expect(cutoutOf({ source: "area", keep: "inside", overlap: 8 })).toEqual({
      url: "https://tiles.example/mesh/area.geojson",
      keep: "inside",
      overlap: 8,
    });
    expect(cutoutOf({ url: "a.geojson", keep: "outside" })).toEqual({
      url: "https://tiles.example/mesh/a.geojson",
      keep: "outside",
    });
    expect(
      cutoutOf({
        url: ["a.geojson", "https://other.example/b.geojson"],
        keep: "outside",
      })
    ).toEqual({
      url: [
        "https://tiles.example/mesh/a.geojson",
        "https://other.example/b.geojson",
      ],
      keep: "outside",
    });
  });
});
