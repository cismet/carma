/**
 * LAYER LAB (throwaway): MapLibre ground height, fast.
 *
 * `map.queryTerrainElevation` works out the tile cover of the whole view on
 * every call just to pick a zoom (MapLibre 5.18 `getElevationForLngLat`):
 * ~0.2 ms per call, far more while tiles load. Asking the terrain at its
 * max zoom skips that (~0.005 ms per call).
 */
import { LngLat } from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

type TerrainInternals = {
  getElevationForLngLatZoom?: (lngLat: LngLat, zoom: number) => number;
  tileManager?: { maxzoom?: number };
};

/**
 * MapLibre ground height from the finest DEM tile loaded at that spot
 * (MapLibre walks up to the nearest loaded parent). null where none is
 * loaded: MapLibre answers 0 there.
 */
export const createGroundSampler = (map: MaplibreMap) => {
  const terrain = (map as unknown as { terrain?: TerrainInternals }).terrain;
  const zoom = terrain?.tileManager?.maxzoom;
  const lngLat = new LngLat(0, 0);
  return (lng: number, lat: number): number | null => {
    let value: number | null | undefined;
    if (terrain?.getElevationForLngLatZoom && typeof zoom === "number") {
      lngLat.lng = lng;
      lngLat.lat = lat;
      value = terrain.getElevationForLngLatZoom(lngLat, zoom);
    } else {
      value = map.queryTerrainElevation([lng, lat]);
    }
    return typeof value === "number" && Number.isFinite(value) && value !== 0
      ? value
      : null;
  };
};
