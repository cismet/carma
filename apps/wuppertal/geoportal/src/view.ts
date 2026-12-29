import { WUPPERTAL } from "@carma-commons/resources";
import type { ShareableViewState } from "@carma-mapping/engines-interop/view-state";

export const WUPPERTAL_INITIAL_VIEW = {
  lngDeg: WUPPERTAL.position.longitude,
  latDeg: WUPPERTAL.position.latitude,
  zoomLeaflet256: 13,
} as const;

/** Rathaus Barmen */
export const WUPPERTAL_HOME_VIEW = {
  lat: 51.2725716,
  lng: 7.1999207,
  zoom: 18,
  altitude: 157,
  pitch: 45,
} satisfies ShareableViewState;
