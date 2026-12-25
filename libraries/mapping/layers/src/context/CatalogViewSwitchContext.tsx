import { createContext, useContext } from "react";

import type { Item } from "../lib/contracts/carma-layers.d";

/**
 * How the host brings its map into the view an item's `mapMode` names, for
 * the catalog's "zur 3D-Ansicht wechseln und hinzufügen". Without one the
 * catalog adds the item in the view the map is in.
 */
export type CatalogViewSwitch = (
  mapMode: NonNullable<Item["mapMode"]>
) => void | Promise<void>;

const CatalogViewSwitchContext = createContext<CatalogViewSwitch | null>(null);

export const CatalogViewSwitchProvider = CatalogViewSwitchContext.Provider;

export const useCatalogViewSwitch = () => useContext(CatalogViewSwitchContext);

const CatalogIs3dContext = createContext(false);

/**
 * Puts the catalog into its 3D form: categories marked `hiddenIn3D` or
 * `disabledIn3D` drop out, and items count as added to a 3D map. Off unless
 * the host sets it.
 */
export const CatalogIs3dProvider = CatalogIs3dContext.Provider;

export const useCatalogIs3d = () => useContext(CatalogIs3dContext);
