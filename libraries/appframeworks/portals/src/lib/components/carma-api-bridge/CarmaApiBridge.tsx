import type { Store } from "redux";

import {
  useMapLayersAdapter,
  type MappingPortalState,
} from "./useMapLayersAdapter";
import { useUiAdapter } from "./useUiAdapter";
import { useGazetteerAdapter } from "./useGazetteerAdapter";
import { useNukeAdapter } from "./useNukeAdapter";

export const CarmaApiBridge = ({
  store,
}: {
  store?: Store<MappingPortalState>;
}) => {
  useMapLayersAdapter(store);
  useUiAdapter();
  useGazetteerAdapter();
  useNukeAdapter(store);
  return null;
};

export default CarmaApiBridge;
