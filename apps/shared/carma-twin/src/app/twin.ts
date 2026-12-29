import { setCityMapConfig } from "@carma-mapping/engines/maplibre";
import { setDefaultThreeOrigin } from "@carma-mapping/engines/threejs";

import { getCarmaTwin } from "../twin/registry";

/**
 * The instance this page is, for every module of the app. Read once: the entry
 * sets it before the app is imported and it never changes afterwards.
 */
export const twin = getCarmaTwin();

// the map libraries fall back to Wuppertal; from here on they fall back to
// this instance's city
setCityMapConfig(twin.map.base);
setDefaultThreeOrigin(
  twin.map.sceneOrigin ?? [twin.view.initial.lngDeg, twin.view.initial.latDeg]
);
