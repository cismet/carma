import { useEffect } from "react";
import { useStore } from "react-redux";

import { carma, registerMapModeController } from "@carma-api";

import type { RootState } from "../../store";
import { getLibre3d } from "../../store/slices/ui";
import { waitForMapMode } from "./wait-for-map-mode";

/**
 * carma-api `getMode`, `mapping3D/2D.activate` and `mapping3D.setEnabled`
 * answer with and switch the maplibre 3D view. `allow3d` is whether the page
 * offers its 3D button. Leaving 3D stops `carma.mapping3D`'s orbit.
 */
export const useLibre3dMapModeController = ({
  enabled,
  allow3d,
  libre3d,
  toggle,
}: {
  enabled: boolean;
  allow3d: boolean;
  libre3d: boolean;
  toggle: () => void;
}) => {
  const store = useStore<RootState>();

  useEffect(() => {
    if (!libre3d) {
      carma.mapping3D.stopOrbit();
    }
  }, [libre3d]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    registerMapModeController({
      // from the store: a caller that waited for the switch asks before the
      // next render
      getMode: () => (getLibre3d(store.getState()) ? "3d" : "2d"),
      setMode: (mode) => {
        if ((mode === "3d") !== libre3d) {
          toggle();
        }
      },
      isSupported3D: () => allow3d,
      whenInMode: (mode) => waitForMapMode(store, mode),
    });
    return () => registerMapModeController(null);
  }, [enabled, allow3d, libre3d, toggle, store]);
};
