import type { Store } from "redux";

import { AddonProvider } from "@carma-mapping/contexts";
import { CarmaMap, type CarmaMapProps } from "@carma-mapping/core";

import type { AddonMapView } from "./addon-map-views";
import { lazyAddon } from "./lazy-addon";
import type { AddonEntry } from "./registry";
import { useAppLayers } from "./use-app-layers";

/**
 * Loaded beside the map, not before it: the host brings the registry and with
 * it the code of every addon that is not lazy itself. When it cannot be loaded
 * the app keeps its map and goes without addons.
 */
const AddonHost = lazyAddon<{ mapView?: AddonMapView }>(() =>
  import("./AddonHost").then(
    (module) => module.AddonHost,
    (error: unknown) => {
      console.error("[ADDON HOST] could not be loaded", error);
      return () => null;
    }
  )
);

export interface CarmaMapWithAddonsProps
  extends Omit<CarmaMapProps, "mapEngine" | "miniMap"> {
  /** What the app switches on, as in the geoportal's routes. */
  addons?: readonly AddonEntry[];
  /** Scopes what addons remember; the `appKey` when left out. */
  addonScope?: string;
  /** The view on screen, for addons limited to one. Default "2d". */
  mapView?: AddonMapView;
  /** The app's Redux store, where it has one, for the addons that need it. */
  store?: Store;
  /**
   * The app decides about the base map alone, so the API offers none to
   * choose from. Default: whether `backgroundLayers` is given. An app that
   * only draws one entry of the settings menu its own way says `false`.
   */
  hasOwnBackground?: boolean;
}

/**
 * `CarmaMap` with an addon host: the app names its addons in a prop and gets
 * the carma API (`window.carma`) for its map, its layers and its base maps.
 *
 * A component of its own instead of a prop on `CarmaMap`, because it pulls the
 * addon registry, all addons and cage, into the app's build. An app that stays
 * with `CarmaMap` has none of that, and no addon can break its deployment.
 *
 * The addons arrive a moment after the map, and with them the API functions
 * for moving it: `available` in `carma.list()` says when. MapLibre only. One
 * per page: the API describes one map.
 */
export const CarmaMapWithAddons = ({
  addons,
  addonScope,
  mapView = "2d",
  store,
  libreLayers,
  extraControls,
  hasOwnBackground,
  ...mapProps
}: CarmaMapWithAddonsProps) => {
  const shownLayers = useAppLayers(
    libreLayers,
    hasOwnBackground ?? mapProps.backgroundLayers !== undefined
  );

  return (
    <AddonProvider
      addons={addons}
      scopeKey={addonScope ?? mapProps.appKey}
      store={store}
    >
      <CarmaMap
        {...mapProps}
        mapEngine="maplibre"
        libreLayers={shownLayers}
        extraControls={
          <>
            {extraControls}
            <AddonHost mapView={mapView} />
          </>
        }
      />
    </AddonProvider>
  );
};
