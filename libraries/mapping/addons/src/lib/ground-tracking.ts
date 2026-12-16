import type { Map as MaplibreMap } from "maplibre-gl";

/**
 * Before every frame MapLibre puts the map's center onto the terrain under it,
 * unless `_elevationFreeze` is set. From 4.3.1 up to 6.11.0 every `easeTo` and
 * `flyTo` over terrain sets it, and only one with `freezeElevation` clears it
 * again (`Camera._finalizeElevation`); otherwise only the end of a drag or zoom
 * gesture over terrain does. After the tilt into 3D it therefore stays set for
 * the rest of the tab, through 2D as well. When terrain comes back, the ground
 * rises under a center left at sea level and a frame is drawn from far too
 * close: the brief zoom-in on the second 3D click.
 *
 * Fixed upstream in 6.11.1 (maplibre-gl-js#8471); this file can go then.
 * `ground-tracking.spec.ts` fails once the field is gone.
 */
type MapWithElevationFreeze = MaplibreMap & { _elevationFreeze?: boolean };

/** Lets MapLibre put the center back onto the ground before the next frame. */
export const resumeGroundTracking = (map: MaplibreMap) => {
  const target = map as MapWithElevationFreeze;
  // a running camera move eases the elevation itself and holds it meanwhile
  if (!target._elevationFreeze || !map.getTerrain() || map.isMoving()) return;
  target._elevationFreeze = false;
};

/**
 * Resumes ground tracking each time terrain is switched on. MapLibre fires
 * `terrain` from `setTerrain`, before the next frame is drawn.
 * Returns the unsubscribe.
 */
export const resumeGroundTrackingOnTerrain = (map: MaplibreMap) => {
  const onTerrain = () => resumeGroundTracking(map);
  map.on("terrain", onTerrain);
  return () => {
    map.off("terrain", onTerrain);
  };
};
