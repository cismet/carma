import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router-dom";

import { CrossTabCommunicationContextProvider } from "react-cismap/contexts/CrossTabCommunicationContextProvider";
import { TopicMapContextProvider } from "react-cismap/contexts/TopicMapContextProvider";

import {
  GazDataProvider,
  SelectionProvider,
} from "@carma-appframeworks/portals";
import {
  detectWebGLContext,
  getHashParams,
  HASH_LAUNCH_MODE,
  resolveHashLaunchMode,
} from "@carma-commons/utils";
import { suppressReactCismapErrors } from "@carma-commons/utils";
import {
  CARMA_MAP_FRAMEWORKS,
  MapFrameworkSwitcherProvider,
} from "@carma-mapping/components";
import {
  LibreContextProvider,
  MapSelectionProvider,
} from "@carma-mapping/contexts";
import {
  HashStateProvider,
  SCENE_VIEW_STATE_ALTITUDE_HASH_KEYS,
} from "@carma-providers/hash-state";

import { Envirometrics3dProvider } from "@carma-appframeworks/envirometrics";

import App from "./App";
import { SYNC_TOKEN } from "./config/app.config";
import { gazDataConfig } from "./config/gazData";
import { LIBRE_MAX_PITCH, LIBRE_NEAR_ZOOM } from "./config/libre.config";
import {
  FLOODINGMAP_HASH_PARAM_NAME_ORDER,
  FLOODINGMAP_STATE_KEY_TO_HASH_PARAM_VALUE_CODEC_MAP,
} from "./config/hash-state.config";
suppressReactCismapErrors();

const enableSync = true;

// WebGL detected synchronously at module load: a 3D link opens the 3D view only
// when the device can draw it. Without a mode in the url the map opens in 2D,
// as the geoportal does. Resolved from the URL before the app mounts.
let hasWebGL = false;
detectWebGLContext((flag) => {
  hasWebGL = flag;
});

const readInitial3dFromHash = (): boolean => {
  const mode = resolveHashLaunchMode(getHashParams(), {
    defaultMode: HASH_LAUNCH_MODE.TWO_D,
    // Wire the codec's altitude key(s) into the 3D check so this app — not the
    // shared util — owns the codec coupling.
    altitudeKeys: SCENE_VIEW_STATE_ALTITUDE_HASH_KEYS,
  });

  return hasWebGL && mode !== HASH_LAUNCH_MODE.TWO_D;
};

const initial3d = readInitial3dFromHash();

const syncedApp = (
  <CrossTabCommunicationContextProvider role="sync" token={SYNC_TOKEN}>
    <App sync={true} is3dSupported={hasWebGL} />
  </CrossTabCommunicationContextProvider>
);

const appWithContext = (
  <HashStateProvider
    stateKeyToHashParamValueCodecMap={
      FLOODINGMAP_STATE_KEY_TO_HASH_PARAM_VALUE_CODEC_MAP
    }
    hashParamNameOrder={FLOODINGMAP_HASH_PARAM_NAME_ORDER}
  >
    <GazDataProvider config={gazDataConfig}>
      <SelectionProvider>
        <TopicMapContextProvider
          appKey={"Hochwasserkarte.Story.Wuppertal"}
          //referenceSystem={MappingConstants.crs3857}
          //referenceSystemDefinition={MappingConstants.proj4crs3857def}
          // baseLayerConf={wuppertalConfig.overridingBaseLayerConf}
          infoBoxPixelWidth={370}
        >
          {/* the 2D/3D button reads this provider; the map itself is one
              MapLibre map in both modes */}
          <MapFrameworkSwitcherProvider
            initialFramework={CARMA_MAP_FRAMEWORKS.LEAFLET}
          >
            <LibreContextProvider>
              <MapSelectionProvider>
                <Envirometrics3dProvider
                  initial3d={initial3d}
                  maxPitchNear={LIBRE_MAX_PITCH}
                  nearZoom={LIBRE_NEAR_ZOOM}
                >
                  {enableSync ? syncedApp : <App is3dSupported={hasWebGL} />}
                </Envirometrics3dProvider>
              </MapSelectionProvider>
            </LibreContextProvider>
          </MapFrameworkSwitcherProvider>
        </TopicMapContextProvider>
      </SelectionProvider>
    </GazDataProvider>
  </HashStateProvider>
);

const router = createHashRouter([
  {
    path: "/",
    element: appWithContext,
  },
]);
const root = createRoot(document.getElementById("root") as HTMLElement);

root.render(<RouterProvider router={router} />);
