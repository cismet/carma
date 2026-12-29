import { MapStyleKeys } from "@carma-twin/app/constants/MapStyleKeys";
import { MODEL_BOUNDS_3857, RELAY_BASE_URL } from "../relay";

import type { FachzwillingRoute } from "@carma-twin/app/constants/fachzwillinge";

/** plain colour styles, the same as the pm-show "Tools" group */
const COLOR_STYLES = "https://tiles.cismet.de/colors";

export const outletFachzwilling: FachzwillingRoute = {
  path: "outlet",
  hideFromCatalog: true,
  // its layers are whatever the remote last pushed, so they must not land in
  // the storage the plain geoportal rehydrates from
  appKey: "outlet",
  ui: { hideAll: true },
  // projected onto the model: the credits box would show up on it at the
  // start and again with every scene that brings other sources
  excludeDefaultAddons: ["attribution"],
  disableMapInteraction: true,
  // the addon owns the view; hash writes would only push history entries and
  // seed the next reload with a view that then has to be fitted away again
  disableHashWrite: true,
  // white and switched on at every start: older scenes hid the base map, and
  // a remembered "hidden" or "black" would carry over into every scene
  disableBackgroundPersistence: true,
  // the app-wide "config" key is stripped after loading and dropped from share
  // links, so the source window carries its own key that nothing else touches
  configHashKey: "usedConfig",
  // a config switched to once, at the latest in the rehearsal, is there again
  // at the venue without a call to the config service
  cacheConfigsById: true,
  availability: {
    deployments: ["localDev", "dev", "pr"],
  },
  /**
   * No map of its own under what the remote sends: a scene brings its base
   * map along as one of its layers. White, the default, lights the plain
   * model; black is no light on it.
   */
  background: {
    defaultCategory: MapStyleKeys.AERIAL,
    layerMap: {
      farbeSchwarz: {
        title: "Schwarz",
        layers: "farbe_schwarz@100",
      },
      farbeWeiss: {
        title: "Weiß",
        layers: "farbe_weiss@100",
      },
    },
    namedLayers: {
      farbe_schwarz: {
        type: "vector",
        style: `${COLOR_STYLES}/black.style.json`,
      },
      farbe_weiss: {
        type: "vector",
        style: `${COLOR_STYLES}/white.style.json`,
      },
    },
    categories: [
      {
        id: MapStyleKeys.TOPO,
        title: "Schwarz",
        entries: ["farbeSchwarz"],
      },
      {
        id: MapStyleKeys.AERIAL,
        title: "Weiß",
        entries: ["farbeWeiss"],
      },
    ],
  },
  addons: [
    {
      addon: "mapRelay",
      // follows no show until a session code is passed as ?relay=; the
      // geoportal's session brings its frame and selection
      config: {
        relayBaseUrl: RELAY_BASE_URL,
        writers: ["presenter", "geoportal"],
      },
    },
    {
      addon: "outlet",
      config: {
        // overridable per launch with ?bounds=minX,minY,maxX,maxY
        bounds3857: MODEL_BOUNDS_3857,
      },
    },
  ],
};
