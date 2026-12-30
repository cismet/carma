import type { Map as MaplibreMap } from "maplibre-gl";

/** the catalog layer a style layer belongs to */
export const layerIdOf = (layer: {
  metadata?: unknown;
}): string | undefined => {
  const id = (layer.metadata as Record<string, unknown> | undefined)?.[
    "carma-layer-id"
  ];
  return typeof id === "string" ? id : undefined;
};

/** catalog layers on the map that paint areas (fills and rasters), sorted */
export const areaLayerIds = (map: MaplibreMap): string[] => {
  const ids = new Set<string>();
  for (const styleId of map.getLayersOrder()) {
    const layer = map.getLayer(styleId);
    if (layer?.type !== "fill" && layer?.type !== "raster") continue;
    const id = layerIdOf(layer);
    if (id !== undefined) ids.add(id);
  }
  return [...ids].sort();
};
