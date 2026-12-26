import { useEffect, useState } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  MAP_LOADING_PHASE,
  useMapLoadingPhasesPending,
} from "@carma-mapping/engines/maplibre";

/** Short completions pass without the indicator ever showing. */
export const SHADOW_COMPLETION_SHOW_DELAY_MS = 400;

const SHADOW_COMPLETION_PHASES = [
  MAP_LOADING_PHASE.SHADOW,
  MAP_LOADING_PHASE.TERRAIN,
];

const useMapMoving = (map: MaplibreMap | null) => {
  const [moving, setMoving] = useState(() => map?.isMoving() ?? false);
  useEffect(() => {
    if (!map) {
      setMoving(false);
      return;
    }
    const start = () => setMoving(true);
    const end = () => setMoving(false);
    setMoving(map.isMoving());
    map.on("movestart", start);
    map.on("moveend", end);
    return () => {
      map.off("movestart", start);
      map.off("moveend", end);
    };
  }, [map]);
  return moving;
};

/**
 * Whether the shadow on the map is still being completed: the sun's shadow
 * converges, offscreen buildings that cast into the view are still loading,
 * or the terrain under them is. Silent while the map moves or the sun is
 * animated, since the shadow is in flux then anyway. Shows after a short
 * delay and drops at once when the work is done.
 */
export const useShadowCompletionPending = (
  map: MaplibreMap | null,
  active: boolean
) => {
  const pending = useMapLoadingPhasesPending(map, SHADOW_COMPLETION_PHASES);
  const moving = useMapMoving(map);
  const wanted = active && pending && !moving;
  const [delayPassed, setDelayPassed] = useState(false);
  useEffect(() => {
    setDelayPassed(false);
    if (!wanted) return;
    const timer = setTimeout(
      () => setDelayPassed(true),
      SHADOW_COMPLETION_SHOW_DELAY_MS
    );
    return () => clearTimeout(timer);
  }, [wanted]);
  return wanted && delayPassed;
};
