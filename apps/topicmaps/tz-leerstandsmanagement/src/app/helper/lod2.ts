import { centerOfMass } from "@turf/center-of-mass";
import { featureCollection } from "@turf/helpers";
import { union } from "@turf/union";
import type maplibregl from "maplibre-gl";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { getTiles3dRuntimeHandles } from "@carma-mapping/engines/maplibre";
import type { LngLat, Utm } from "../types/location";
import { lngLatToUtm, utmToLngLat } from "./geo";

export const getLod2Scenes = (map: maplibregl.Map) =>
  getTiles3dRuntimeHandles(map)
    .map(({ scene }) => scene)
    .filter(({ id }) => id.includes("lod2"));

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

/** the ALKIS footprint of a building, in pieces where tile borders cut it */
export const findFootprint = (
  map: maplibregl.Map,
  sourceId: string,
  alkisId: string
) =>
  map.querySourceFeatures(sourceId, {
    sourceLayer: "building",
    filter: ["==", ["get", "id"], alkisId],
  }) as maplibregl.MapGeoJSONFeature[];

const distanceToEdge = ([x, y]: Utm, [ax, ay]: Utm, [bx, by]: Utm) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
  const clamped = Math.max(0, Math.min(1, t));
  return Math.hypot(x - ax - clamped * dx, y - ay - clamped * dy);
};

/** distance to the nearest wall, negative outside and in courtyards */
const clearance = (point: Utm, rings: Utm[][]) => {
  const [x, y] = point;
  let inside = false;
  let distance = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i += 1) {
      const a = ring[i - 1];
      const b = ring[i];
      distance = Math.min(distance, distanceToEdge(point, a, b));
      if (
        a[1] > y !== b[1] > y &&
        x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
      ) {
        inside = !inside;
      }
    }
  }
  return inside ? distance : -distance;
};

const GRID_STEPS = 40;

/** centre of mass, or the point farthest from all walls for L shapes and courtyards */
export const footprintMiddle = (pieces: Feature[]): LngLat => {
  const polygons = pieces.map(({ geometry }) => ({
    type: "Feature" as const,
    properties: {},
    geometry: geometry as Polygon | MultiPolygon,
  }));
  const whole =
    (polygons.length > 1 && union(featureCollection(polygons))) || polygons[0];
  const { geometry } = whole;
  const rings = (
    geometry.type === "Polygon"
      ? geometry.coordinates
      : geometry.coordinates.flat()
  ).map((ring) => ring.map((position) => lngLatToUtm(position as LngLat)));

  const xs = rings.flat().map(([x]) => x);
  const ys = rings.flat().map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const stepX = (Math.max(...xs) - minX) / GRID_STEPS;
  const stepY = (Math.max(...ys) - minY) / GRID_STEPS;

  const center = lngLatToUtm(
    centerOfMass(whole).geometry.coordinates as LngLat
  );
  const centerClearance = clearance(center, rings);
  let deepest = center;
  let deepestClearance = centerClearance;
  for (let column = 1; column < GRID_STEPS; column += 1) {
    for (let row = 1; row < GRID_STEPS; row += 1) {
      const point: Utm = [minX + column * stepX, minY + row * stepY];
      const distance = clearance(point, rings);
      if (distance > deepestClearance) {
        deepest = point;
        deepestClearance = distance;
      }
    }
  }
  return utmToLngLat(
    centerClearance >= deepestClearance / 2 ? center : deepest
  );
};
