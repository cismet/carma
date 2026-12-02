import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  DEFAULT_HASH_LAUNCH_FLAG_2D_KEY,
  DEFAULT_HASH_LAUNCH_FLAG_3D_KEY,
} from "@carma-commons/utils";
import { useHashState } from "@carma-providers/hash-state";

/** what the 3D view of the flooding map shares with the rest of the app */
type Flooding3dContextType = {
  /** the map shows its 3D view: tilted, with the mesh or LoD2 */
  is3d: boolean;
  /** read live, for guards that must not wait for a render */
  getIs3d: () => boolean;
  /** the one MapLibre map of the app, 2D and 3D */
  map: MaplibreMap | null;
  setMap: (map: MaplibreMap | null) => void;
  toggle3d: () => void;
};

const Flooding3dContext = createContext<Flooding3dContextType | null>(null);

/** hash keys of a tilted view that mean nothing to the flat map */
const ORIENTATION_HASH_KEYS = ["bearing", "pitch"];

/**
 * The 3D state of the flooding map. 2D and 3D are the same MapLibre map, as in
 * geoportal 1.5; 3D tilts it and swaps the background for the mesh or LoD2.
 * The `3d` launch flag in the hash carries the mode across reloads and links.
 */
export const Flooding3dProvider = ({
  initial3d,
  children,
}: {
  initial3d: boolean;
  children: ReactNode;
}) => {
  const [is3d, setIs3d] = useState(initial3d);
  const is3dRef = useRef(initial3d);
  const [map, setMap] = useState<MaplibreMap | null>(null);
  const { updateHashState } = useHashState();

  const getIs3d = useCallback(() => is3dRef.current, []);

  const toggle3d = useCallback(() => {
    if (!is3dRef.current) {
      updateHashState(
        { [DEFAULT_HASH_LAUNCH_FLAG_3D_KEY]: "" },
        {
          label: "app/hgk:enter3d",
          clearStateKeys: [DEFAULT_HASH_LAUNCH_FLAG_2D_KEY],
          replace: true,
        }
      );
      is3dRef.current = true;
      setIs3d(true);
      return;
    }
    is3dRef.current = false;
    setIs3d(false);
    updateHashState(undefined, {
      label: "app/hgk:leave3d",
      clearStateKeys: [DEFAULT_HASH_LAUNCH_FLAG_3D_KEY, ...ORIENTATION_HASH_KEYS],
      replace: true,
    });
  }, [updateHashState]);

  const value = useMemo(
    () => ({ is3d, getIs3d, map, setMap, toggle3d }),
    [is3d, getIs3d, map, toggle3d]
  );

  return (
    <Flooding3dContext.Provider value={value}>
      {children}
    </Flooding3dContext.Provider>
  );
};

export const useFlooding3d = () => {
  const context = useContext(Flooding3dContext);
  if (!context) {
    throw new Error("useFlooding3d needs a Flooding3dProvider above it");
  }
  return context;
};
