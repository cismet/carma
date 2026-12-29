import type { MapMode } from "@carma-api";

import { getLibre3d, getLibre3dTransition } from "../../store/slices/ui";
import type { RootState } from "../../store";

/**
 * How long a switch may take before the caller gets an answer anyway: under
 * the 20 seconds the AI's server waits for the page. A map in a hidden tab
 * gets no frames, so its switch ends only once the tab is visible again.
 */
export const MAP_MODE_PATIENCE_MS = 15_000;

type StateSource = {
  getState: () => Pick<RootState, "ui">;
  subscribe: (listener: () => void) => () => void;
};

const isInMode = ({ getState }: StateSource, mode: MapMode) => {
  const state = getState() as RootState;
  return getLibre3d(state) === (mode === "3d") && !getLibre3dTransition(state);
};

/**
 * Resolves true once the map has arrived in `mode`: the 3D view loaded and
 * the camera tilted, or the map flat again on its 2D base map. False when
 * that takes longer than `patienceMs`; the switch then goes on by itself.
 */
export const waitForMapMode = (
  store: StateSource,
  mode: MapMode,
  patienceMs = MAP_MODE_PATIENCE_MS
): Promise<boolean> =>
  new Promise((resolve) => {
    if (isInMode(store, mode)) {
      resolve(true);
      return;
    }
    const finish = (arrived: boolean) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(arrived);
    };
    const timer = setTimeout(() => finish(false), patienceMs);
    const unsubscribe = store.subscribe(() => {
      if (isInMode(store, mode)) finish(true);
    });
  });
