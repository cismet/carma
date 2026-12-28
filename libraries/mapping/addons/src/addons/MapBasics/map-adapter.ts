import type { Map as LeafletMap } from "leaflet";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { MapAdapter } from "@carma-api";
import { setHomeViewOverride } from "@carma-mapping/engines-interop/view-state";

import {
  flyLibreCameraTo3D,
  readLibreCameraPosition3D,
} from "./libre-camera-3d";
import type { LibreOrbit } from "./libre-orbit";
import { waitForStillMap } from "./wait-for-still-map";

/** without a zoom a flight goes close to the ground; Leaflet scale */
const DEFAULT_FLIGHT_ZOOM = 18;
const DEFAULT_FIT_PADDING_PX = 40;

type MapBasicsMaps = {
  libreMap: MaplibreMap | null;
  /** where an app still has one */
  leafletMap: LeafletMap | null;
  /** the orbit of `libreMap`, null without one */
  orbit: LibreOrbit | null;
};

/**
 * The map behind `carma.mapping`, `carma.mapping2D` and `carma.mapping3D`.
 * Zooms are on the Leaflet scale, which MapLibre trails by one. An app with a
 * 3D view answers the mode itself through `registerMapModeController`.
 */
export const createMapAdapter = ({
  libreMap,
  leafletMap,
  orbit,
}: MapBasicsMaps): MapAdapter => ({
  getMode: () => "2d",
  setMode: () => undefined,
  // the app's home button reads this override with `useHomeViewOverride` and
  // merges it over its own home view
  setHomeOverride: (view) => setHomeViewOverride(view),

  getPosition2D: () => {
    if (libreMap) {
      const { lat, lng } = libreMap.getCenter();
      return { lat, lng, zoom: libreMap.getZoom() + 1 };
    }
    if (!leafletMap) {
      return null;
    }
    const { lat, lng } = leafletMap.getCenter();
    return { lat, lng, zoom: leafletMap.getZoom() };
  },
  zoomIn2D: () => {
    (libreMap ?? leafletMap)?.zoomIn();
  },
  zoomOut2D: () => {
    (libreMap ?? leafletMap)?.zoomOut();
  },
  flyTo2D: (lat, lng, zoom = DEFAULT_FLIGHT_ZOOM) => {
    if (libreMap) {
      libreMap.flyTo({ center: [lng, lat], zoom: zoom - 1 });
      return;
    }
    leafletMap?.flyTo([lat, lng], zoom);
  },
  fitBounds2D: (minLng, minLat, maxLng, maxLat, padding) => {
    if (libreMap) {
      libreMap.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: padding ?? DEFAULT_FIT_PADDING_PX }
      );
      return true;
    }
    if (!leafletMap) {
      return false;
    }
    leafletMap.fitBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      padding === undefined ? undefined : { padding: [padding, padding] }
    );
    return true;
  },
  whenStill2D: () => (libreMap ? waitForStillMap(libreMap) : Promise.resolve()),

  getCameraPosition3D: () =>
    libreMap ? readLibreCameraPosition3D(libreMap) : null,
  zoomIn3D: () => {
    libreMap?.zoomIn();
  },
  zoomOut3D: () => {
    libreMap?.zoomOut();
  },
  flyTo3D: (lon, lat, height) => {
    if (libreMap) flyLibreCameraTo3D(libreMap, lon, lat, height);
  },
  startOrbit3D: () => {
    orbit?.start();
  },
  stopOrbit3D: () => {
    orbit?.stop();
  },
  isOrbiting3D: () => orbit?.isOrbiting ?? false,
});
