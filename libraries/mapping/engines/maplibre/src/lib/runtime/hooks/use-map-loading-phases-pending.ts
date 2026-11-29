import { useCallback, useSyncExternalStore } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import type { MapLoadingPhase } from "../../core/map-loading-progress";
import {
  getMapLoadingProgress,
  subscribeMapLoadingProgress,
} from "../integrations/map-loading-progress";

/** Whether any of the given phases still has open work on the map. Reads the
 * loading registry only; content tracking stays with `useMapLoadingProgress`,
 * so a phase indicator does not switch the map-wide bar's bookkeeping on. */
export const useMapLoadingPhasesPending = (
  map: MaplibreMap | null,
  phases: readonly MapLoadingPhase[]
) => {
  const phaseKey = phases.join();
  const subscribe = useCallback(
    (listener: () => void) =>
      map ? subscribeMapLoadingProgress(map, listener) : () => undefined,
    [map]
  );
  const snapshot = useCallback(() => {
    const wanted = phaseKey.split(",");
    return getMapLoadingProgress(map).pendingPhases.some((phase) =>
      wanted.includes(phase)
    );
  }, [map, phaseKey]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
};
