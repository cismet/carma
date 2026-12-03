import { useEffect, useState } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  createFloodLayer,
  FLOOD_LOOK_DEFAULT,
  NRW_DGM1_TERRAIN,
  type FloodLayerHandle,
} from "@carma-mapping/addons";

import { getFloodSurfaceUrl } from "../config/libre.config";

/**
 * The model's water in the 3D view: the water surface of the chosen scenario,
 * where and as high as the model has it. A new scenario builds a new layer.
 * The water ripples: it is never quite still, and the staff gauge at `pole`
 * sends rings out when it is put in. Returns the layer, for the water
 * settings panel.
 */
export const useFloodWater3d = (
  map: MaplibreMap | null,
  scenarioKey: string | undefined,
  pole: [number, number] | null
) => {
  const [handle, setHandle] = useState<FloodLayerHandle | null>(null);
  useEffect(() => {
    const url = scenarioKey ? getFloodSurfaceUrl(scenarioKey) : undefined;
    if (!map || !url) return;
    const next = createFloodLayer({
      map,
      terrain: NRW_DGM1_TERRAIN,
      surface: { url },
      // ignored with a model surface
      level: 0,
      opacity: 1,
      look: FLOOD_LOOK_DEFAULT,
      ripples: true,
      onError: (error: unknown) => {
        console.warn("[FLOODINGMAP 3D] water surface failed", error);
      },
    });
    setHandle(next);
    return () => {
      setHandle(null);
      next.destroy();
    };
  }, [map, scenarioKey]);

  const poleLng = pole?.[0];
  const poleLat = pole?.[1];
  useEffect(() => {
    if (!handle) return;
    handle.setPole(
      poleLng !== undefined && poleLat !== undefined ? [poleLng, poleLat] : null
    );
  }, [handle, poleLng, poleLat]);

  return handle;
};
