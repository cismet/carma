import type { StyleSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";

import { cutOutOfTilesetStyle } from "./cutOutOfTilesetStyle";

const style = (tileset: object) =>
  ({
    version: 8,
    sources: {},
    layers: [
      {
        id: "houses",
        type: "background",
        metadata: { carmaConf: { "3d": { tilesetUrl: "t.json", ...tileset } } },
      },
      {
        id: "shadows",
        type: "background",
        metadata: { carmaConf: { nonSelectable: true } },
      },
      { id: "plain", type: "background" },
    ],
  } as unknown as StyleSpecification);

describe("cutOutOfTilesetStyle", () => {
  const cut = cutOutOfTilesetStyle(["a.geojson", "b.geojson"]);

  it("leaves the areas out of the tilesets and the 2D layers alone", () => {
    const before = style({});
    const [houses, shadows, plain] = cut(before).layers;
    expect(houses.metadata).toEqual({
      carmaConf: {
        "3d": {
          tilesetUrl: "t.json",
          cutout: { url: ["a.geojson", "b.geojson"], keep: "outside" },
        },
      },
    });
    expect(shadows).toEqual(before.layers[1]);
    expect(plain.metadata).toBeUndefined();
  });

  it("does not touch the cutout a tileset has of its own", () => {
    const own = { cutout: { url: "mesh.geojson", keep: "inside" } };
    expect(cut(style(own)).layers[0]).toEqual(style(own).layers[0]);
  });
});
