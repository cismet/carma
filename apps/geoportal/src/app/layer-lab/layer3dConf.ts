// How polygon layers show in the 3D views, as a style declares it in
// `metadata.carmaConf["3d"].polygons` (layerUtils merges the style's carmaConf
// into the layer's `conf`). Every key is optional; what a style leaves out
// comes from the defaults below.
//
// {
//   "polygons": {
//     "mode": "colour" | "glass" | "ground"
//           | { "mesh": <mode>, "lod2": <mode> },
//     "colour": {
//       "mesh": { "shading": 0.5, "monochrome": true },
//       "lod2": { "shading": 0.5, "monochrome": false }
//     },
//     "glass": {
//       "opacity": { "mesh": 0.25, "lod2": 0.25 },
//       "heightMode": "follow" | "fixed" | "flat",
//       "height": 25, "offset": 3, "lid": 0.4, "storeys": true,
//       "greyInside": false, "greyBrightness": 1, "showPeaks": false
//     }
//   }
// }
// Opacity can also be one number for both views. 0 hides the glass,
// 0.25 preserves the original glass shading, and 1 is fully opaque.
import type { AreaGlassSettings, GlassHeightMode } from "./areaGlass";

/** colour: painted onto mesh or buildings; glass: glass bodies; ground: lies on the ground */
export type PolygonMode = "colour" | "glass" | "ground";

/** mesh: a tileset provides the ground; lod2: buildings stand on the map */
export type BaseMode = "mesh" | "lod2";

export type ColourSettings = { shading: number; monochrome: boolean };

export type PolygonPresentation = {
  mode: PolygonMode;
  colour: ColourSettings;
  glass: AreaGlassSettings;
};

/** mesh: Einfärben, monochrome; LoD2: layers stay on the ground under the buildings */
export const DEFAULT_POLYGON_MODE: Record<BaseMode, PolygonMode> = {
  mesh: "colour",
  lod2: "ground",
};

export const DEFAULT_COLOUR: Record<BaseMode, ColourSettings> = {
  mesh: { shading: 0.5, monochrome: true },
  lod2: { shading: 0.5, monochrome: false },
};

export const DEFAULT_GLASS: AreaGlassSettings = {
  // Front wall at mid-height, before highlights: mix(0.38, 0.12, 0.5).
  opacity: 0.25,
  height: 25,
  heightMode: "follow",
  offset: 3,
  roof: 0.4,
  storeys: true,
  grey: false,
  greyBrightness: 1,
  peaks: false,
};

type Dict = Record<string, unknown>;

const isRecord = (value: unknown): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const numberIn = (
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const booleanOr = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

const modeOf = (value: unknown): PolygonMode | undefined => {
  if (value === "colour" || value === "glass" || value === "ground") {
    return value;
  }
  // "off" reads as: no 3D treatment, the layer lies on the ground
  if (value === "off") return "ground";
  return undefined;
};

const HEIGHT_MODES: GlassHeightMode[] = ["follow", "fixed", "flat"];

const readGlass = (glass: unknown, base: BaseMode): AreaGlassSettings => {
  if (!isRecord(glass)) return { ...DEFAULT_GLASS };
  const opacity = glass["opacity"];
  const heightMode = HEIGHT_MODES.includes(glass["heightMode"] as GlassHeightMode)
    ? (glass["heightMode"] as GlassHeightMode)
    : DEFAULT_GLASS.heightMode;
  return {
    opacity: numberIn(
      isRecord(opacity) ? opacity[base] : opacity,
      0,
      1,
      DEFAULT_GLASS.opacity
    ),
    heightMode,
    height: numberIn(glass["height"], 5, 100, DEFAULT_GLASS.height),
    offset: numberIn(glass["offset"], -30, 30, DEFAULT_GLASS.offset),
    roof: numberIn(glass["lid"], 0, 1, DEFAULT_GLASS.roof),
    storeys: booleanOr(glass["storeys"], DEFAULT_GLASS.storeys),
    grey: booleanOr(glass["greyInside"], DEFAULT_GLASS.grey),
    greyBrightness: numberIn(
      glass["greyBrightness"],
      0.2,
      3,
      DEFAULT_GLASS.greyBrightness
    ),
    peaks: booleanOr(glass["showPeaks"], DEFAULT_GLASS.peaks),
  };
};

/** The polygon presentation of one layer in one base mode, from its `conf`. */
export const readPolygonPresentation = (
  conf: unknown,
  base: BaseMode
): PolygonPresentation => {
  const threeD = isRecord(conf) ? conf["3d"] : undefined;
  const polygons = isRecord(threeD) ? threeD["polygons"] : undefined;
  if (!isRecord(polygons)) {
    return {
      mode: DEFAULT_POLYGON_MODE[base],
      colour: { ...DEFAULT_COLOUR[base] },
      glass: { ...DEFAULT_GLASS },
    };
  }
  const rawMode = polygons["mode"];
  const mode =
    (isRecord(rawMode) ? modeOf(rawMode[base]) : modeOf(rawMode)) ??
    DEFAULT_POLYGON_MODE[base];
  const colourAll = isRecord(polygons["colour"]) ? polygons["colour"] : {};
  const colour = isRecord(colourAll[base]) ? (colourAll[base] as Dict) : {};
  return {
    mode,
    colour: {
      shading: numberIn(colour["shading"], 0, 1, DEFAULT_COLOUR[base].shading),
      monochrome: booleanOr(
        colour["monochrome"],
        DEFAULT_COLOUR[base].monochrome
      ),
    },
    glass: readGlass(polygons["glass"], base),
  };
};
