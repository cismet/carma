import { createContext, useContext } from "react";

import type { Item } from "../lib/contracts/carma-layers.d";

/**
 * How the host brings its map into the view an item's `mapMode` names, for
 * the catalog's "zur 3D-Ansicht wechseln und hinzufügen". Without one the
 * catalog asks the map framework switcher, which knows Leaflet and Cesium
 * only; the Geoportal's MapLibre map has a 3D view of its own.
 */
export type CatalogViewSwitch = (
  mapMode: NonNullable<Item["mapMode"]>
) => void | Promise<void>;

const CatalogViewSwitchContext = createContext<CatalogViewSwitch | null>(null);

export const CatalogViewSwitchProvider = CatalogViewSwitchContext.Provider;

export const useCatalogViewSwitch = () => useContext(CatalogViewSwitchContext);
