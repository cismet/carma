import {
  isMapStyleContourLineLayer,
  isMapStyleElevationLabelLayer,
  isMapStyleHouseNumberLabelLayer,
  isMapStylePointLabelLayer,
  isMapStyleRoadLabelLayer,
  isMapStyleWaterLabelLayer,
  type RuntimeStyleLayer,
} from "../runtime/integrations/map-style-layer-suppression";
import { isMeshGroundLayer } from "./mesh-ground-style";
import { isTerrainMapStyleLayerHidden } from "./terrain-map-style";

/**
 * Textured-mesh map style policy. Keep authored shield colors and water text.
 * Runtime capture, restoration and change detection live in the scene registry.
 */
export const MESH_MAP_STYLE = {
  showHouseNumbers: false,
  contourOpacity: 0.5,
  labelHaloColor: "#808080",
  streetLabelSizeFactor: 1.4,
  streetLabelHaloWidth: 1.5,
} as const;

/**
 * A layer that stands in for a 3D layer in 2D (`carmaConf["3d"].skipIn2D`,
 * e.g. the trunk dots under the tree crowns). The 3D layer already makes it
 * transparent while it draws and reads its visibility as the switch for the
 * whole layer, so hiding it here would take the 3D objects away as well.
 */
const isThreeDimensionalStandInLayer = (layer: RuntimeStyleLayer): boolean => {
  const carmaConf = layer.metadata?.["carmaConf"] as
    | { "3d"?: { skipIn2D?: unknown } }
    | undefined;
  return carmaConf?.["3d"]?.skipIn2D === true;
};

export const isMeshMapStyleLayerHidden = (
  layer: RuntimeStyleLayer,
  showElevationLines = false,
  showElevationLabels = false
): boolean => {
  if (
    layer.type === "custom" ||
    layer.id.startsWith("carma-") ||
    isThreeDimensionalStandInLayer(layer) ||
    isMeshGroundLayer(layer)
  )
    return false;
  // LAYER LAB (throwaway branch): the lab decides per layer whether the mesh
  // hides it (the lab draws it itself) or keeps it in the drape
  const labOverride = (
    globalThis as {
      __carmaLayerLab?: {
        meshHidden?: (layer: RuntimeStyleLayer) => boolean | undefined;
      };
    }
  ).__carmaLayerLab?.meshHidden?.(layer);
  if (labOverride !== undefined) return labOverride;
  if (
    isTerrainMapStyleLayerHidden(layer, showElevationLines, showElevationLabels)
  )
    return true;
  if (isMapStyleHouseNumberLabelLayer(layer))
    return !MESH_MAP_STYLE.showHouseNumbers;
  return layer.type !== "symbol" && !isMapStyleContourLineLayer(layer);
};

export type MeshLabelPaintProperty =
  | "text-color"
  | "text-halo-color"
  | "text-halo-width"
  | "text-halo-blur"
  | "icon-color"
  | "text-size";

/** Scale an authored `text-size`; legacy stop functions are left alone. */
const scaleTextSize = (authored: unknown, factor: number): unknown => {
  if (typeof authored === "number")
    return Math.round(authored * factor * 10) / 10;
  if (Array.isArray(authored)) return ["*", factor, authored];
  return undefined;
};

/**
 * Line labels the mesh drape restyles. Point labels (icons and text placed
 * at a point) keep their authored paint.
 */
export const isMeshStyledLabelLayer = (layer: RuntimeStyleLayer): boolean =>
  !isMapStylePointLabelLayer(layer) &&
  (isMapStyleWaterLabelLayer(layer) ||
    isMapStyleElevationLabelLayer(layer) ||
    isMapStyleRoadLabelLayer(layer));

export const getMeshLabelPaint = (
  layer: RuntimeStyleLayer,
  textColor: string | null,
  authoredProperty: (
    layer: RuntimeStyleLayer,
    property: MeshLabelPaintProperty
  ) => unknown
): Array<[MeshLabelPaintProperty, unknown]> => {
  // Water names keep their authored blue and only drop the halo.
  if (isMapStyleWaterLabelLayer(layer)) return [["text-halo-width", 0]];
  // Contour and spot-height numbers: sun colored, no halo, draped or lifted.
  // Without a sun (shadow simulation off) they stay white.
  if (isMapStyleElevationLabelLayer(layer)) {
    return [
      ["text-color", textColor ?? "#ffffff"],
      ["text-halo-width", 0],
    ];
  }
  // Point labels keep their authored paint.
  if (isMapStylePointLabelLayer(layer)) return [];
  // Draped street names are lit and shadowed in place on the mesh, so they
  // stay pure white. They also get more body and a crisp, narrower halo so
  // the halo does not creep into the glyphs on the textured ground.
  const paint: Array<[MeshLabelPaintProperty, unknown]> = [
    ["text-color", "#ffffff"],
    ["text-halo-color", MESH_MAP_STYLE.labelHaloColor],
    ["text-halo-width", MESH_MAP_STYLE.streetLabelHaloWidth],
    ["text-halo-blur", 0],
  ];
  const size = scaleTextSize(
    authoredProperty(layer, "text-size"),
    MESH_MAP_STYLE.streetLabelSizeFactor
  );
  if (size !== undefined) paint.push(["text-size", size]);
  return paint;
};
