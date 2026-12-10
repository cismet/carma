import "./index.css";
import { StrictMode } from "react";
import * as ReactDOM from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router-dom";

import CrossTabCommunicationContextProvider from "react-cismap/contexts/CrossTabCommunicationContextProvider";
import TopicMapContextProvider from "react-cismap/contexts/TopicMapContextProvider";

import {
  Envirometrics3dProvider,
  WUPPERTAL_3D_TILT_RAMP,
} from "@carma-appframeworks/envirometrics";
import {
  GazDataProvider,
  SelectionProvider,
} from "@carma-appframeworks/portals";
import {
  detectWebGLContext,
  getHashParams,
  HASH_LAUNCH_MODE,
  resolveHashLaunchMode,
  suppressReactCismapErrors,
} from "@carma-commons/utils";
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

import App from "./App";
import { gazDataConfig } from "./config/gazData";

suppressReactCismapErrors();

// WebGL detected synchronously at module load: a 3D link opens the 3D view
// only when the device can draw it. Without a mode in the url the map opens
// in 2D, as the geoportal does.
let hasWebGL = false;
detectWebGLContext((flag) => {
  hasWebGL = flag;
});

const initial3d =
  hasWebGL &&
  resolveHashLaunchMode(getHashParams(), {
    defaultMode: HASH_LAUNCH_MODE.TWO_D,
    altitudeKeys: SCENE_VIEW_STATE_ALTITUDE_HASH_KEYS,
  }) !== HASH_LAUNCH_MODE.TWO_D;

// CarmaMap nests its own hash state for the map; the one here is for the 3D
// view, which writes the `3d` flag. The route is read from the hash by the
// map itself (`#/fliessgeschwindigkeiten`), so every path renders the app.
const appWithContext = (
  <HashStateProvider>
    <GazDataProvider config={gazDataConfig}>
      <SelectionProvider>
        <CrossTabCommunicationContextProvider
          role="sync"
          token="floodingAndRainhazardSyncWupp"
        >
          <TopicMapContextProvider
            appKey={"cismetRainhazardMap.Wuppertal"}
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
                    tiltRamp={WUPPERTAL_3D_TILT_RAMP}
                  >
                    <App is3dSupported={hasWebGL} />
                  </Envirometrics3dProvider>
                </MapSelectionProvider>
              </LibreContextProvider>
            </MapFrameworkSwitcherProvider>
          </TopicMapContextProvider>
        </CrossTabCommunicationContextProvider>
      </SelectionProvider>
    </GazDataProvider>
  </HashStateProvider>
);

const router = createHashRouter([{ path: "*", element: appWithContext }]);

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);
root.render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
