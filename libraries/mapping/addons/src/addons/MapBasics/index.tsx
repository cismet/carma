import { useLayoutEffect } from "react";

import { registerMapping } from "@carma-api";

import type { AddonComponentProps } from "../../lib/registry";
import { createLibreOrbit } from "./libre-orbit";
import { createMapAdapter } from "./map-adapter";

/**
 * The map itself as part of the carma API: where it is, moving it, its 3D
 * camera, the home view. The one addon every page with an `AddonHost` has:
 * the host mounts it by itself and nobody can switch it off. Headless.
 *
 * The page's layers and base maps are not here, they are the app's own state;
 * whoever keeps them registers them with `registerMapLayers`.
 */
export const MapBasics = ({
  leafletMap,
  libreMap,
}: Pick<AddonComponentProps<"map">, "leafletMap" | "libreMap">) => {
  // a layout effect: other addons call the API in their effects on mount
  useLayoutEffect(() => {
    const orbit = libreMap ? createLibreOrbit(libreMap) : null;
    registerMapping(createMapAdapter({ libreMap, leafletMap, orbit }));
    return () => {
      orbit?.destroy();
      registerMapping(null);
    };
  }, [libreMap, leafletMap]);

  return null;
};
