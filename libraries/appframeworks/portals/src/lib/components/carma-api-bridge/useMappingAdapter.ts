import { useContext, useEffect, useLayoutEffect, useRef } from "react";
import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";
import { useLibreContext } from "@carma-mapping/contexts";
import { parseToMapLayer } from "@carma-mapping/utils";
import {
  useCatalogDataOptional,
  type CatalogDataContextValue,
  type Item,
} from "@carma-mapping/layers";
import { setHomeViewOverride } from "@carma-mapping/engines-interop/view-state";
import { registerMapping, type MapAdapter } from "@carma-api";

import { useMapStyle } from "../../contexts/MapStyleProvider";
import { layerVisibilityAction } from "./layer-visibility-action";
import { waitForCatalogItem } from "./wait-for-catalog-item";
import { waitForStillMap } from "./wait-for-still-map";
import { createLibreOrbit, type LibreOrbit } from "./libre-orbit";
import {
  flyLibreCameraTo3D,
  readLibreCameraPosition3D,
} from "./libre-camera-3d";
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
 * Registers the `carma.mapping` / `carma.mapping2D` / `carma.mapping3D`
 * adapter. Grabs the leaflet map (TopicMapContext) and the maplibre map, plus
 * the optional Redux store for the active-layer state. An app with a 3D view
 * answers the mode itself through `registerMapModeController`.
 * Catalog lookups (`addLayer` id resolution) read the LayerCatalogProvider,
 * when one is mounted above.
 *
 * To add a mapping function: extend `MapAdapter` in `@carma-api`, then add the
 * closure to the adapter object below.
 */
export const useMappingAdapter = (store?: Store<MappingPortalState>): void => {
  const topicMap = useContext<typeof TopicMapContext>(TopicMapContext);
  const { setCurrentStyle } = useMapStyle();
  const catalogData = useCatalogDataOptional();
  // read through a ref: `addLayer` waits for a catalog that is still loading
  const catalogRef = useRef(catalogData);
  catalogRef.current = catalogData;
  const { map: libreMap } = useLibreContext();
  // The orbit of `carma.mapping3D`, made on first use for the map at hand.
  const orbitRef = useRef<LibreOrbit | null>(null);

  useEffect(
    () => () => {
      orbitRef.current?.destroy();
      orbitRef.current = null;
    },
    []
  );

  useLayoutEffect(() => {
    // Live engine handles, resolved per call so they track mount/unmount.
    const getLeafletMap = () =>
      topicMap?.routedMapRef?.leafletMap?.leafletElement ?? null;

    const getOrbit = (): LibreOrbit | null => {
      if (!libreMap) return null;
      if (orbitRef.current?.map !== libreMap) {
        orbitRef.current?.destroy();
        orbitRef.current = createLibreOrbit(libreMap);
      }
      return orbitRef.current;
    };

    const adapter: MapAdapter = {
      getMode: () => "2d",
      setMode: () => undefined,
      // the app's home button reads this override with `useHomeViewOverride`
      // and merges it over its own home view
      setHomeOverride: (view) => setHomeViewOverride(view),

      // 2d (MapLibre, or Leaflet where an app still has it) -------------------
      getPosition2D: () => {
        // reported on the Leaflet scale, the one `flyTo2D` takes
        if (libreMap) {
          const { lat, lng } = libreMap.getCenter();
          return { lat, lng, zoom: libreMap.getZoom() + 1 };
        }
        const map = getLeafletMap();
        if (!map) return null;
        const center = map.getCenter();
        return { lat: center.lat, lng: center.lng, zoom: map.getZoom() };
      },
      zoomIn2D: () => {
        if (libreMap) {
          libreMap.zoomIn();
          return;
        }
        getLeafletMap()?.zoomIn();
      },
      zoomOut2D: () => {
        if (libreMap) {
          libreMap.zoomOut();
          return;
        }
        getLeafletMap()?.zoomOut();
      },
      flyTo2D: (lat, lng, zoom) => {
        // `zoom` is on the Leaflet scale, which MapLibre trails by one
        if (libreMap) {
          libreMap.flyTo({ center: [lng, lat], zoom: (zoom ?? 18) - 1 });
          return;
        }
        const map = getLeafletMap();
        if (!map) return;
        map.flyTo([lat, lng], zoom ?? 18);
      },
      fitBounds2D: (minLng, minLat, maxLng, maxLat, padding) => {
        if (libreMap) {
          libreMap.fitBounds(
            [
              [minLng, minLat],
              [maxLng, maxLat],
            ],
            { padding: padding ?? 40 }
          );
          return true;
        }
        const map = getLeafletMap();
        if (!map) {
          return false;
        }
        map.fitBounds(
          [
            [minLat, minLng],
            [maxLat, maxLng],
          ],
          padding === undefined ? undefined : { padding: [padding, padding] }
        );
        return true;
      },
      whenStill2D: () =>
        libreMap ? waitForStillMap(libreMap) : Promise.resolve(),
      // 3d (the same MapLibre map) -----------------------------------------
      getCameraPosition3D: () =>
        libreMap ? readLibreCameraPosition3D(libreMap) : null,
      zoomIn3D: () => {
        libreMap?.zoomIn();
      },
      zoomOut3D: () => {
        libreMap?.zoomOut();
      },
      flyTo3D: (lon, lat, height) => {
        if (libreMap) flyLibreCameraTo3D(libreMap, lon, lat, height);
      },
      startOrbit3D: () => {
        getOrbit()?.start();
      },
      stopOrbit3D: () => {
        orbitRef.current?.stop();
      },
      isOrbiting3D: () => orbitRef.current?.isOrbiting ?? false,

      // layers — active-layer state lives in redux (needs the store), the
      // catalog for addLayer id resolution comes from the LayerCatalogProvider
      ...(store && {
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
      }),
    };
    registerMapping(adapter);
    return () => registerMapping(null);
  }, [topicMap, setCurrentStyle, store, libreMap]);
};
