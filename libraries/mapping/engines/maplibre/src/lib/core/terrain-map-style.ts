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
  metadata?: unknown;
};

/**
 * A layer that declares `metadata.carmaConf.bakedLighting` draws light or
 * shade computed in advance, e.g. the ground shadows that come with a
 * building set whose own colours are baked.
 */
const declaresBakedLighting = (layer: StyleLayerIdentity): boolean =>
  (layer.metadata as { carmaConf?: { bakedLighting?: unknown } } | undefined)
    ?.carmaConf?.bakedLighting === true;

/**
 * Relief rasters are shading too, even when the style calls them `raster`,
 * and so is anything declaring baked lighting: the sun simulation replaces
 * all of it.
 */
export const isTerrainShadingStyleLayer = (
  layer: StyleLayerIdentity
): boolean =>
  layer.type === "hillshade" ||
  layer.type === "color-relief" ||
  declaresBakedLighting(layer) ||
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

/**
 * Declare a style's lighting as baked: its tileset's colours are precomputed
 * light and shade, every other layer is precomputed shadow. Under the shadow
 * simulation the tileset is then drawn as white lit clay that takes the shadow
 * controls' building colour, and the other layers are hidden like relief. For
 * hosts whose style file does not declare it itself.
 */
export const markBakedLightingStyle = (
  style: StyleSpecification
): StyleSpecification => ({
  ...style,
  layers: style.layers.map((layer) => {
    const metadata = (layer.metadata ?? {}) as {
      carmaConf?: Record<string, unknown> & {
        "3d"?: Record<string, unknown>;
      };
    };
    const carmaConf = metadata.carmaConf ?? {};
    const tileset = carmaConf["3d"];
    return {
      ...layer,
      metadata: {
        ...metadata,
        carmaConf: tileset
          ? {
              ...carmaConf,
              "3d": {
                ...tileset,
                bakedLighting: true,
                shadowBuildingStyle: true,
              },
            }
          : { ...carmaConf, bakedLighting: true },
      },
    };
  }),
});

/** Flat albedo for terrain/LoD2; the shared Three lighting owns all shading. */
export const TERRAIN_MAP_STYLE = {
  baseColor: "#ffffff",
  opacity: 1,
} as const;
