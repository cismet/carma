import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type maplibregl from "maplibre-gl";

import {
  DEFAULT_HASH_LAUNCH_FLAG_2D_KEY,
  DEFAULT_HASH_LAUNCH_FLAG_3D_KEY,
} from "@carma-commons/utils";
import {
  ADDON_CAMERA_RESTRICTION_PRIORITY,
  setAddonCameraRestriction,
  useLibre3dToggle,
  useTerrainWhileCameraFree,
} from "@carma-mapping/addons";
import {
  DEFAULT_MAX_PITCH,
  WUPPERTAL_TERRAIN_SOURCE_ID,
} from "@carma-mapping/engines/maplibre";
import {
  SCENE_VIEW_STATE_TWO_D_UNSUPPORTED_HASH_PARAMS,
  useHashState,
} from "@carma-providers/hash-state";

/** what the 3D view of an envirometrics map shares with its app */
export type Envirometrics3dContextValue = {
  /** the map shows its 3D view */
  is3d: boolean;
  /**
   * entering or leaving 3D: the 3D layers lie on the 2D background until the
   * camera has tilted (or is flat again)
   */
  transition: boolean;
  /** the one MapLibre map, 2D and 3D */
  map: maplibregl.Map | null;
  setMap: (map: maplibregl.Map | null) => void;
  toggle3d: () => void;
};

const Envirometrics3dContext =
  createContext<Envirometrics3dContextValue | null>(null);

const TERRAIN_EXAGGERATION = 1;

/**
 * The 3D view of an envirometrics map, with the geoportal 1.5 behaviour: one
 * MapLibre map for 2D and 3D, the 3D button tilts it and swaps the background
 * for the app's 3D layers (see `EnvirometricsMap` `libre3dLayers`), the
 * camera is free and terrain is on only while 3D is shown. The `3d` launch
 * flag in the hash carries the mode across reloads and links.
 */
export const Envirometrics3dProvider = ({
  initial3d = false,
  terrainSource = WUPPERTAL_TERRAIN_SOURCE_ID,
  children,
}: {
  /** open in 3D, e.g. from the `3d` flag of a link */
  initial3d?: boolean;
  /** the terrain source the 3D styles bring */
  terrainSource?: string;
  children: ReactNode;
}) => {
  const [is3d, setIs3d] = useState(initial3d);
  // a 3D link enters like the button does: 3D layers first, then the tilt
  const [transition, setTransition] = useState(initial3d);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const { updateHashState } = useHashState();

  const { toggle } = useLibre3dToggle(map, {
    libre3d: is3d,
    transition,
    setLibre3d: setIs3d,
    setTransition,
  });
  useTerrainWhileCameraFree(map, true, terrainSource, TERRAIN_EXAGGERATION);

  // the flat map keeps its camera north-up and flat (CarmaMap restrictCamera);
  // the 3D layers keep it free until a leaving camera is flat again, as the
  // geoportal's cameraRestriction addon does with "unless3dLayersActive"
  const cameraOwner = useRef(Symbol("envirometrics3d")).current;
  const cameraFree = is3d || transition;
  useEffect(() => {
    if (!map || !cameraFree) return;
    setAddonCameraRestriction(
      map,
      cameraOwner,
      { restricted: false, maxPitch: DEFAULT_MAX_PITCH },
      ADDON_CAMERA_RESTRICTION_PRIORITY.ROUTE
    );
    return () => {
      setAddonCameraRestriction(map, cameraOwner, null);
    };
  }, [map, cameraFree, cameraOwner]);

  // the hash follows the mode; skip the first run, the url already says it.
  // Pitch and bearing stay: this write is a location.replace, the map reads
  // it back as a popstate, and a missing pitch would snap the camera flat
  // before the leave ease starts. The map's own writes drop them once flat.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (is3d) {
      updateHashState(
        { [DEFAULT_HASH_LAUNCH_FLAG_3D_KEY]: "" },
        {
          label: "envirometrics:enter3d",
          clearStateKeys: [DEFAULT_HASH_LAUNCH_FLAG_2D_KEY],
          replace: true,
        }
      );
      return;
    }
    updateHashState(undefined, {
      label: "envirometrics:leave3d",
      clearStateKeys: [
        DEFAULT_HASH_LAUNCH_FLAG_3D_KEY,
        ...SCENE_VIEW_STATE_TWO_D_UNSUPPORTED_HASH_PARAMS,
      ],
      replace: true,
    });
  }, [is3d, updateHashState]);

  const handleSetMap = useCallback(
    (instance: maplibregl.Map | null) => setMap(instance),
    []
  );

  const value = useMemo(
    () => ({ is3d, transition, map, setMap: handleSetMap, toggle3d: toggle }),
    [is3d, transition, map, handleSetMap, toggle]
  );

  return (
    <Envirometrics3dContext.Provider value={value}>
      {children}
    </Envirometrics3dContext.Provider>
  );
};

/**
 * The 3D view of the surrounding `Envirometrics3dProvider`; null without one
 * (a map that is 2D only).
 */
export const useEnvirometrics3d = (): Envirometrics3dContextValue | null =>
  useContext(Envirometrics3dContext);
