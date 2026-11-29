import type { StyleSpecification } from "maplibre-gl";
import {
  isMapStyleContourLineLayer,
  isMapStyleElevationLabelLayer,
  type RuntimeStyleLayer,
} from "../runtime/integrations/map-style-layer-suppression";

/**
 * Terrain/LoD2 map style policy: preserve basemap colors and labels.
 * Elevation details are opt-in. Mesh uses the same elevation gates, but owns
 * its separate paint policy for line labels.
 */
export const isTerrainMapStyleLayerHidden = (
  layer: RuntimeStyleLayer,
  showElevationLines = false,
  showElevationLabels = false
): boolean =>
  !layer.id.startsWith("carma-") &&
  ((!showElevationLines && isMapStyleContourLineLayer(layer)) ||
    (!showElevationLabels && isMapStyleElevationLabelLayer(layer)));

type StyleLayerIdentity = {
  id: string;
  type: string;
  source?: unknown;
  "source-layer"?: unknown;
};

/** Relief rasters are shading too, even when the style calls them `raster`. */
export const isTerrainShadingStyleLayer = (
  layer: StyleLayerIdentity
): boolean =>
  layer.type === "hillshade" ||
  layer.type === "color-relief" ||
  (layer.type === "raster" &&
    /(?:schummerung|hillshade|combshade|colordem|shaded[-_ ]?relief)/i.test(
      [layer.id, layer.source, layer["source-layer"]].join(":")
    ));

/** Prepare albedo before installation, not after its unused relief tiles load. */
export const prepareTerrainDrapeStyle = (
  style: StyleSpecification
): StyleSpecification => {
  const removedSources = new Set<string>();
  const layers = style.layers.filter((layer) => {
    if (!isTerrainShadingStyleLayer(layer)) return true;
    if ("source" in layer) removedSources.add(layer.source);
    return false;
  });
  const retainedSources = new Set(
    layers.flatMap((layer) => ("source" in layer ? [layer.source] : []))
  );
  if (style.terrain) retainedSources.add(style.terrain.source);
  return {
    ...style,
    sources: Object.fromEntries(
      Object.entries(style.sources).filter(
        ([id]) => !removedSources.has(id) || retainedSources.has(id)
      )
    ),
    layers,
  };
};

/** Flat albedo for terrain/LoD2; the shared Three lighting owns all shading. */
export const TERRAIN_MAP_STYLE = {
  baseColor: "#ffffff",
  opacity: 1,
  opaqueDrapeProperties: new Map<string, string>([
    ["background", "background-opacity"],
    ["fill", "fill-opacity"],
    ["raster", "raster-opacity"],
  ]),
} as const;
