import { pointOnFeature } from "@turf/point-on-feature";
import type maplibregl from "maplibre-gl";
import type { LngLat } from "../types/location";

/** a hit on the LoD2 tileset carries the ALKIS kind of the object it shows */
export const isLod2Hit = (properties: Record<string, unknown>) =>
  "alkis_kind" in properties && "building_id" in properties;

/** ALKIS id of a LoD2 building; bridges and other Bauwerke have none */
export const lod2BuildingId = (
  properties: Record<string, unknown>
): string | undefined => {
  const id = properties.building_id;
  return properties.alkis_kind === "gebaeude" && typeof id === "string" && id
    ? id
    : undefined;
};

/**
 * The ALKIS footprint of a building from the loaded tiles. A footprint cut by
 * tile borders comes in pieces; any of them lies inside the building.
 */
export const findFootprint = (
  map: maplibregl.Map,
  sourceId: string,
  alkisId: string
): maplibregl.MapGeoJSONFeature | undefined =>
  map.querySourceFeatures(sourceId, {
    sourceLayer: "building",
    filter: ["==", ["get", "id"], alkisId],
  })[0] as maplibregl.MapGeoJSONFeature | undefined;

export const pointInside = (feature: GeoJSON.Feature): LngLat =>
  pointOnFeature(feature).geometry.coordinates as LngLat;
