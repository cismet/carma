import {
  isLayerGroup,
  type Layer,
  type LayerStackEntry,
} from "@carma-mapping/layers";

/** what a raster starts with in 3D, so the ground shows through it */
export const RASTER_3D_DEFAULT_OPACITY = 0.75;

const isRasterLayer = (layer: Layer): boolean =>
  layer.layerType === "wmts" || layer.layerType === "wmts-nt";

/**
 * The opacity a layer is drawn with and its slider shows. A raster hides the
 * ground under it completely, so in 3D it starts see-through, until the
 * visitor moves its slider: then their value holds in 2D and 3D alike.
 *
 * Only for a raster that stands on its own at full opacity. A group's slider
 * scales its members, and a layer with an `opacityTransition` or without a
 * slider (`skipSelection`) is driven by its owner.
 */
export const layerOpacityInView = (
  entry: LayerStackEntry,
  is3dView: boolean
): number => {
  const opacity = entry.opacity ?? 1;
  if (
    !is3dView ||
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
