import type { Map as MaplibreMap, MapSourceDataEvent } from "maplibre-gl";

type TerrainDepthHost = {
  painter?: { terrainFacilitator?: { dirty: boolean } } | null;
};

/**
 * With terrain, MapLibre keeps a depth and a coords framebuffer of the ground
 * (painter.ts `maybeDrawDepthAndCoords`) and redraws them only when the camera
 * matrix changes, `terrainFacilitator.dirty` is set, or
 * `terrain.tileManager.anyTilesAfterTime(renderTime)` reports new terrain tiles.
 * In 5.18 that last check never fires after the first draw: the tile side
 * stores `performance.now()`, the painter side `Date.now()` (fixed upstream in
 * maplibre-gl-js #7812, after 5.18, clock only). Even with that fix it bumps
 * only when a new terrain tile key appears, not when the raster-dem data of an
 * existing key arrives (map.ts `_terrainDataCallback` frees the RTT, nothing
 * else).
 *
 * So after a load at rest, the depth stays drawn from a parent or flat DEM.
 * MapLibre's own depth occlusion and every runtime that borrows that depth
 * (the mesh drape's ground test in shared-three-map-style-shaders.ts) then see
 * the wrong ground: the drape leaves photo strips until the camera moves.
 * Marking the depth pass dirty on every terrain tile arrival fixes that. The
 * flag coalesces, so a burst of tiles costs one depth redraw in the next frame;
 * the `sourcedata` event itself already schedules that frame.
 *
 * PRIVATE API: map.painter.terrainFacilitator.dirty, the same flag map.ts sets
 * on the 'terrain' event. Without it this does nothing.
 */
export const attachTerrainDepthRefresh = (map: MaplibreMap): (() => void) => {
  const onSourceData = (event: MapSourceDataEvent) => {
    if (event.dataType !== "source" || !event.tile) return;
    const terrainSource = map.getTerrain()?.source;
    if (!terrainSource || event.sourceId !== terrainSource) return;
    const facilitator = (map as unknown as TerrainDepthHost).painter
      ?.terrainFacilitator;
    if (facilitator) facilitator.dirty = true;
  };

  map.on("sourcedata", onSourceData);
  return () => {
    map.off("sourcedata", onSourceData);
  };
};
