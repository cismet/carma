import { useEffect } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  createFloodLayer,
  FLOOD_LOOK_DEFAULT,
  NRW_DGM1_TERRAIN,
} from "@carma-mapping/addons";

import { getFloodSurfaceUrl } from "../config/libre.config";

/**
 * The model's water in the 3D view: the water surface of the chosen scenario,
 * where and as high as the model has it. A new scenario builds a new layer.
 */
export const useFloodWater3d = (
  map: MaplibreMap | null,
  scenarioKey: string | undefined
) => {
  useEffect(() => {
    const url = scenarioKey ? getFloodSurfaceUrl(scenarioKey) : undefined;
    if (!map || !url) return;
    const handle = createFloodLayer({
      map,
      terrain: NRW_DGM1_TERRAIN,
      surface: { url },
      // ignored with a model surface
      level: 0,
      opacity: 1,
      look: FLOOD_LOOK_DEFAULT,
      onError: (error: unknown) => {
        console.warn("[FLOODINGMAP 3D] water surface failed", error);
      },
    });
    return () => handle.destroy();
  }, [map, scenarioKey]);
};
