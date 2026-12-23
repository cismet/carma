import maplibregl from "maplibre-gl";
import { Raycaster, Vector3, type Mesh } from "three";
import type { SharedThreeSceneLayer } from "@carma-mapping/engines/maplibre";
import type { LngLat } from "../types/location";
import { getLod2Scenes } from "./lod2";

const RAY_START_ALTITUDE = 1000;
const DOWN = new Vector3(0, -1, 0);

/** Roof altitudes at the given points, undefined where no building is loaded. */
export const pickRoofAltitudes = (
  map: maplibregl.Map,
  layer: SharedThreeSceneLayer,
  points: LngLat[]
): (number | undefined)[] => {
  const meshes: Mesh[] = [];
  for (const { root } of getLod2Scenes(map)) {
    // not the root itself, it is hidden under the mesh
    for (const child of root.children) {
      child.traverseVisible((object) => {
        if ((object as Mesh).isMesh) meshes.push(object as Mesh);
      });
    }
  }
  const raycaster = new Raycaster();
  return points.map((point) => {
    const ground = layer.projectLngLatToScene(point, 0);
    const start = layer.projectLngLatToScene(point, RAY_START_ALTITUDE);
    if (!ground || !start || meshes.length === 0) return undefined;
    raycaster.set(start, DOWN);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    return (
      hit &&
      ((hit.point.y - ground.y) / (start.y - ground.y)) * RAY_START_ALTITUDE
    );
  });
};

type Terrain = Parameters<
  maplibregl.Map["transform"]["locationToScreenPoint"]
>[1];

/** points behind the camera would be mirrored onto the screen */
const isInFrontOfCamera = (
  map: maplibregl.Map,
  lngLat: LngLat,
  altitude: number
) => {
  const { transform } = map;
  const camera = maplibregl.MercatorCoordinate.fromLngLat(
    transform.getCameraLngLat(),
    transform.getCameraAltitude()
  );
  const point = maplibregl.MercatorCoordinate.fromLngLat(lngLat, altitude);
  const pitch = (map.getPitch() * Math.PI) / 180;
  const bearing = (map.getBearing() * Math.PI) / 180;
  return (
    (point.x - camera.x) * Math.sin(pitch) * Math.sin(bearing) -
      (point.y - camera.y) * Math.sin(pitch) * Math.cos(bearing) -
      (point.z - camera.z) * Math.cos(pitch) >
    0
  );
};

export const projectAtAltitude = (
  map: maplibregl.Map,
  lngLat: LngLat,
  altitude: number | undefined
): maplibregl.Point | undefined => {
  if (!isInFrontOfCamera(map, lngLat, altitude ?? map.transform.elevation)) {
    return undefined;
  }
  if (altitude === undefined) return map.project(lngLat);
  // locationToScreenPoint asks the terrain for nothing but the elevation
  const terrain = { getElevationForLngLat: () => altitude };
  return map.transform.locationToScreenPoint(
    maplibregl.LngLat.convert(lngLat),
    terrain as unknown as Terrain
  );
};
