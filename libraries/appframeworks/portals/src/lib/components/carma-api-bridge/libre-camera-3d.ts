import type maplibregl from "maplibre-gl";
import type { CameraPosition3D } from "@carma-api";
import { fromCarmaViewPitchRadToCesiumPitchRad } from "@carma-commons/camera/model";
import { degToRad, radToDegNumeric, type Degrees } from "@carma-units";

/**
 * The camera calls of `carma.mapping3D` on the MapLibre 3D view, answering in
 * the angles the Cesium camera used to report: heading clockwise from north
 * in [0, 360), pitch 0 at the horizon and -90 straight down, roll in degrees.
 * Heights are MapLibre's, metres above sea level; Cesium's were above the
 * ellipsoid, about 47 m more in Wuppertal.
 */

const normalizeHeadingDeg = (bearingDeg: number): number =>
  ((bearingDeg % 360) + 360) % 360;

/** where the camera's eye is and where it looks */
export const readLibreCameraPosition3D = (
  map: maplibregl.Map
): CameraPosition3D => {
  const { lng, lat } = map.transform.getCameraLngLat();
  return {
    lon: lng,
    lat,
    height: map.transform.getCameraAltitude(),
    heading: normalizeHeadingDeg(map.getBearing()),
    pitch: radToDegNumeric(
      fromCarmaViewPitchRadToCesiumPitchRad(degToRad(map.getPitch() as Degrees))
    ),
    roll: map.getRoll(),
  };
};

/**
 * Flies the camera's eye to the point at `height`, north up and looking
 * straight down, as Cesium's `camera.flyTo` without an orientation did.
 * Without `height` the camera keeps its current one.
 */
export const flyLibreCameraTo3D = (
  map: maplibregl.Map,
  lon: number,
  lat: number,
  height?: number
): void => {
  const altitude = height ?? map.transform.getCameraAltitude();
  map.flyTo(
    map.calculateCameraOptionsFromCameraLngLatAltRotation(
      [lon, lat],
      altitude,
      0,
      0,
      0
    )
  );
};
