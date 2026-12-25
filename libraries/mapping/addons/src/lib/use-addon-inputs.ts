import { useContext } from "react";
import type { Map as LeafletMap } from "leaflet";
import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";

import { carma } from "@carma-api";
import { useLibreContext } from "@carma-mapping/contexts";

import { useAddonStore } from "./AddonStateContext";

/** What both addon hosts hand every addon besides its config and target. */
export const useAddonInputs = () => {
  const topicMap = useContext<typeof TopicMapContext>(TopicMapContext);
  const { map: libreMap } = useLibreContext();
  const store = useAddonStore();
  // resolved per render; the context updates once the routed map ref is set
  const leafletMap: LeafletMap | null =
    topicMap?.routedMapRef?.leafletMap?.leafletElement ?? null;
  return { carma, leafletMap, libreMap, store };
};
