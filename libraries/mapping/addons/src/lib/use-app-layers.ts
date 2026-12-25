import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { registerMapLayers, type MapLayersAdapter } from "@carma-api";
import { useBackgroundChoice, type LibreLayer } from "@carma-mapping/core";

const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

/**
 * The id a layer of the app goes by in the carma API. `carmaLayerId` where the
 * app gave one, several layers may share it; else the layer's name, which for
 * a WMS is its layer list.
 */
export const appLayerId = (layer: LibreLayer): string => {
  const { carmaLayerId, name, layers } = layer as {
    carmaLayerId?: string;
    name?: string;
    layers?: string;
  };
  return carmaLayerId ?? name ?? layers ?? layer.type;
};

export const appLayerIds = (layers: readonly LibreLayer[] = []): string[] => [
  ...new Set(layers.map(appLayerId)),
];

/**
 * Registers the layers and base maps of an app that keeps them in its own code
 * and not in a store (`registerMapLayers`), and returns the layers to draw.
 *
 * The app's list is fixed as far as the API goes: layers can be hidden and
 * shown, not added or removed, so those two functions are not available. The
 * hiding happens here, the app does not hear of it and it ends with the
 * session.
 *
 * `hasOwnBackground` says that the app sets the base map itself. The choice in
 * the settings menu then does nothing, and neither would the API's.
 */
export const useAppLayers = (
  layers: LibreLayer[] | undefined,
  hasOwnBackground: boolean
): LibreLayer[] | undefined => {
  const background = useBackgroundChoice();
  const [hidden, setHidden] = useState(NOTHING_HIDDEN);
  // the API answers from the refs: what it just hid is hidden for the next
  // call, before React has rendered
  const hiddenRef = useRef(hidden);
  const layersRef = useRef(layers);
  layersRef.current = layers;

  useLayoutEffect(() => {
    const hasLayer = (id: string) =>
      appLayerIds(layersRef.current).includes(id);
    const adapter: MapLayersAdapter = {
      hasLayer,
      getLayerIDs: () => appLayerIds(layersRef.current),
      getLayerVisibility: (id) =>
        hasLayer(id) ? !hiddenRef.current.has(id) : null,
      setLayerVisibility: (id, visible) => {
        if (!hasLayer(id)) {
          return false;
        }
        const next = new Set(hiddenRef.current);
        if (visible) {
          next.delete(id);
        } else {
          next.add(id);
        }
        hiddenRef.current = next;
        setHidden(next);
        return true;
      },
      ...(!hasOwnBackground && {
        getBackgroundLayers: background.list,
        setBackgroundLayer: background.choose,
      }),
    };
    registerMapLayers(adapter);
    return () => registerMapLayers(null);
  }, [background, hasOwnBackground]);

  // the app's own array as long as nothing is hidden: a new one rebuilds the
  // map's style
  return useMemo(
    () =>
      hidden.size === 0
        ? layers
        : layers?.filter((layer) => !hidden.has(appLayerId(layer))),
    [layers, hidden]
  );
};
