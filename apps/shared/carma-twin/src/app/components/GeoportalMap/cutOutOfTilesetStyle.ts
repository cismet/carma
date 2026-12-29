import type { StyleSpecification } from "maplibre-gl";

type CarmaConf = { "3d"?: Record<string, unknown> };

/**
 * Leaves the areas of the given GeoJSON files out of a style's 3D tilesets.
 * A tileset that has a cutout of its own keeps that one.
 */
export const cutOutOfTilesetStyle =
  (footprints: readonly string[]) =>
  (style: StyleSpecification): StyleSpecification => {
    const cut = (metadata: unknown): unknown => {
      const carmaConf = (metadata as { carmaConf?: CarmaConf } | undefined)
        ?.carmaConf;
      const tileset = carmaConf?.["3d"];
      if (!tileset || tileset["cutout"]) return metadata;
      return {
        ...(metadata as object),
        carmaConf: {
          ...carmaConf,
          "3d": { ...tileset, cutout: { url: footprints, keep: "outside" } },
        },
      };
    };
    return {
      ...style,
      metadata: cut(style.metadata),
      layers: style.layers.map((layer) => ({
        ...layer,
        metadata: cut(layer.metadata),
      })),
    };
  };
