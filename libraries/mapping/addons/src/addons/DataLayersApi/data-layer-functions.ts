import type { Store } from "redux";

import {
  defineApiFunction,
  type ApiFunction,
  type carma as carmaApi,
} from "@carma-api";
import type { Item } from "@carma-mapping/layers";
import { parseToMapLayer } from "@carma-mapping/utils";

import { dataLayersApi, type DataLayer } from "./data-layers-api";

/**
 * The code behind `data-layers-api.ts`: a finished style with its data inline
 * becomes a layer of its own the way a saved measurement does
 * (`SaveCesiumAnnotations`), so the layer list, the info box, the highlight,
 * persistence and share links treat it like any other vector layer.
 */

const FIT_PADDING_PX = 80;
/** what the layer's service is called where the geoportal shows it */
const SERVICE_NAME = "carmaTwin-Assistent";

type DataLayerDeps = {
  carma: typeof carmaApi;
  store: Store;
};

const addDataLayer = async (
  { carma, store }: DataLayerDeps,
  { fit, ...layer }: DataLayer & { fit: boolean }
) => {
  const item = {
    id: layer.id,
    title: layer.title,
    description: layer.description,
    type: "layer",
    layerType: "vector",
    serviceName: SERVICE_NAME,
    keywords: [],
    tags: ["Assistent"],
    vectorStyle: JSON.stringify(layer.style),
    ...(layer.legend !== undefined && { vectorLegend: layer.legend }),
  } as unknown as Item;
  const parsed = await parseToMapLayer(item, false, true);
  if (!parsed) {
    throw new Error("the geoportal could not read the layer");
  }
  const replaced = carma.mapping2D.hasLayer(layer.id);
  // the host's `mapping` slice; libraries do not import the app's store
  store.dispatch({
    type: replaced ? "mapping/updateLayer" : "mapping/appendLayer",
    payload: parsed,
  });
  if (!carma.mapping2D.hasLayer(layer.id)) {
    throw new Error("the page did not take the layer");
  }
  if (replaced) {
    // an open info box shows the old data
    store.dispatch({
      type: "features/dropInfoElementsOfLayers",
      payload: [layer.id],
    });
  }
  if (fit) {
    const [west, south, east, north] = layer.bbox;
    carma.mapping2D.fitBounds(west, south, east, north, FIT_PADDING_PX);
    await carma.mapping2D.whenStill();
  }
  return { layerId: layer.id, replaced };
};

const removeDataLayer = (
  { carma, store }: DataLayerDeps,
  layerId: string
): void => {
  if (!carma.mapping2D.hasLayer(layerId)) {
    throw new Error(`layer "${layerId}" is not on the map`);
  }
  carma.mapping2D.removeLayer(layerId);
  // an open info box of the layer goes with it
  store.dispatch({
    type: "features/dropInfoElementsOfLayers",
    payload: [layerId],
  });
};

export const createDataLayerFunctions = (deps: DataLayerDeps): ApiFunction[] =>
  [
    defineApiFunction({
      ...dataLayersApi.add,
      run: (input) => addDataLayer(deps, input),
    }),
    defineApiFunction({
      ...dataLayersApi.remove,
      run: ({ layerId }) => {
        removeDataLayer(deps, layerId);
        return null;
      },
    }),
  ] satisfies ApiFunction[];
