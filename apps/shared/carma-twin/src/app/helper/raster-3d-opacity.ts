import {
  isLayerGroup,
  type Layer,
  type LayerStackEntry,
} from "@carma-mapping/layers";

/** what a raster starts with on the 3D map, so the map shows through it */
export const RASTER_3D_DEFAULT_OPACITY = 0.75;

const isRasterLayer = (layer: Layer): boolean =>
  layer.layerType === "wmts" || layer.layerType === "wmts-nt";

/**
 * The opacity a layer is drawn with and its slider shows. On the 3D map a
 * raster hides the ground under it completely, so it starts see-through there,
 * until the visitor moves its slider: then their value holds in every view.
 * A mesh keeps its light and dark under a raster at full opacity, so there
 * (as in 2D) it starts opaque.
 *
 * Only for a raster that stands on its own at full opacity. A group's slider
 * scales its members, and a layer with an `opacityTransition` or without a
 * slider (`skipSelection`) is driven by its owner.
 */
export const layerOpacityInView = (
  entry: LayerStackEntry,
  on3dMap: boolean
): number => {
  const opacity = entry.opacity ?? 1;
  if (
    !on3dMap ||
    opacity !== 1 ||
    isLayerGroup(entry) ||
    !isRasterLayer(entry) ||
    entry.opacitySetByUser ||
    entry.group ||
    entry.skipSelection ||
    entry.opacityTransition !== undefined
  ) {
    return opacity;
  }
  return RASTER_3D_DEFAULT_OPACITY;
};
