import { useLayoutEffect, useRef } from "react";
import { parseToMapLayer } from "@carma-mapping/utils";
import {
  useCatalogDataOptional,
  type CatalogDataContextValue,
  type Item,
} from "@carma-mapping/layers";
import { registerMapLayers, type MapLayersAdapter } from "@carma-api";

import { useMapStyle } from "../../contexts/MapStyleProvider";
import { layerVisibilityAction } from "./layer-visibility-action";
import { waitForCatalogItem } from "./wait-for-catalog-item";
import type { BackgroundLayerCatalogEntry } from "../../types";

import type { Store } from "redux";

export interface MappingPortalState {
  /** The layers currently on the map. */
  mapping?: {
    layers?: Array<{ id: string; visible?: boolean; permanent?: boolean }>;
    backgroundLayers?: BackgroundLayerCatalogEntry[];
  };
  [key: string]: unknown;
}

/** True when a layer with the given id is currently on the map. */
export const hasLayerById = (state: MappingPortalState, id: string): boolean =>
  state.mapping?.layers?.some((layer) => layer.id === id) ?? false;

export const selectLayerVisibility = (
  state: MappingPortalState,
  id: string
): boolean | null => {
  const layer = state.mapping?.layers?.find((candidate) => candidate.id === id);
  return layer ? layer.visible !== false : null;
};

/** IDs of the layers currently on the map, in order. */
export const selectLayerIDs = (state: MappingPortalState): string[] =>
  state.mapping?.layers?.map((layer) => layer.id) ?? [];

/**
 * Look a layer up in the catalog by id, or `undefined`. The assembled catalog
 * comes first: only it knows the layers the additional config adds on their
 * own. The service structure covers the time before a catalog was derived.
 */
export const findCatalogItemById = (
  id: string,
  catalogItems: CatalogDataContextValue["catalogItems"] | undefined,
  serviceCategories: CatalogDataContextValue["serviceCategories"] | undefined
): Item | undefined => {
  const item = catalogItems?.get(id);
  if (item) {
    return item;
  }
  for (const category of serviceCategories ?? []) {
    const found = category.layers.find((layer) => layer.id === id);
    if (found) {
      return found;
    }
  }
  return undefined;
};

/**
 * Registers the layers and base maps of the page (`registerMapLayers`): the
 * active layers live in the app's Redux store, the catalog that `addLayer`
 * looks ids up in comes from the LayerCatalogProvider, when one is mounted
 * above. Without a store nothing is registered. The map itself, its position
 * and its flights, comes from the `map` addon.
 *
 * To add a layer function: extend `MapLayersAdapter` in `@carma-api`, then add
 * the closure to the adapter object below.
 */
export const useMapLayersAdapter = (
  store?: Store<MappingPortalState>
): void => {
  const { setCurrentStyle } = useMapStyle();
  const catalogData = useCatalogDataOptional();
  // read through a ref: `addLayer` waits for a catalog that is still loading
  const catalogRef = useRef(catalogData);
  catalogRef.current = catalogData;

  useLayoutEffect(() => {
    if (!store) {
      return;
    }
    const layers: MapLayersAdapter = {
      hasLayer: (id: string): boolean => hasLayerById(store.getState(), id),
      getLayerIDs: (): string[] => selectLayerIDs(store.getState()),
      getLayerVisibility: (id: string): boolean | null =>
        selectLayerVisibility(store.getState(), id),
      removeLayer: (id: string): boolean => {
        if (!hasLayerById(store.getState(), id)) {
          return false;
        }
        store.dispatch({ type: "mapping/removeLayer", payload: id });
        // the app keeps its permanent rows, so the answer is what is left
        return !hasLayerById(store.getState(), id);
      },
      setLayerVisibility: (id: string, visible: boolean): boolean => {
        store.dispatch(layerVisibilityAction(store.getState(), id, visible));
        return true;
      },
      addLayer: async (id: string): Promise<boolean> => {
        if (hasLayerById(store.getState(), id)) {
          return false; // already on the map
        }
        const item = await waitForCatalogItem(
          () =>
            findCatalogItemById(
              id,
              catalogRef.current?.catalogItems,
              catalogRef.current?.serviceCategories
            ),
          () =>
            !!catalogRef.current &&
            (catalogRef.current.loadingCapabilities ||
              catalogRef.current.loadingServiceIds.length > 0)
        );
        if (!item) {
          return false; // unknown id, or no LayerCatalogProvider mounted
        }
        const mapLayer = await parseToMapLayer(item, false, true);
        if (hasLayerById(store.getState(), id)) {
          return false; // somebody else added it in the meantime
        }
        store.dispatch({ type: "mapping/appendLayer", payload: mapLayer });
        return true;
      },
      // the reducers resolve the members and the entry themselves, so the
      // bridge only carries the request over
      createWorkflowGroup: (spec): boolean => {
        store.dispatch({ type: "mapping/createWorkflowGroup", payload: spec });
        return true;
      },
      updateStackEntry: (id, patch): boolean => {
        store.dispatch({
          type: "mapping/updateStackEntry",
          payload: { id, patch },
        });
        return true;
      },
      getBackgroundLayers: () =>
        (store.getState().mapping?.backgroundLayers ?? []).map(
          ({ id, title, group }) => ({ id, title, group })
        ),
      setBackgroundLayer: (id: string): boolean => {
        const entry = (store.getState().mapping?.backgroundLayers ?? []).find(
          (candidate) => candidate.id === id
        );
        if (!entry) {
          return false;
        }
        // Mirror the app's applyBackgroundLayer: remember the chosen variant
        // for its category, set it as the active background (id is the
        // category id), then flip the map style.
        store.dispatch({
          type: "mapping/setSelectedByCategory",
          payload: { categoryId: entry.group, layer: entry.config },
        });
        store.dispatch({
          type: "mapping/setBackgroundLayer",
          payload: { ...entry.config, id: entry.group },
        });
        setCurrentStyle(entry.style);
        return true;
      },
    };
    registerMapLayers(layers);
    return () => registerMapLayers(null);
  }, [setCurrentStyle, store]);
};
