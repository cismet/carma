import { useMemo } from "react";

import { readViewStateHashNumber } from "@carma-mapping/engines-interop/view-state";
import { useHashState } from "@carma-providers/hash-state";

import config from "../config";
import { FLOODINGMAP_HASH_KEYS } from "../config/hash-state.config";
import { DEFAULT_HOME_VIEW_REF } from "../config/view.config";

const readRestoredQueryPosition = (
  queryX: number | undefined,
  queryY: number | undefined
): [number, number] | undefined =>
  Number.isFinite(queryX) && Number.isFinite(queryY)
    ? [queryX, queryY]
    : undefined;

export const useFloodingmapInitialValues = () => {
  const { getHashStateValues } = useHashState();
  const initialHashStateValues = getHashStateValues();
  const initialQueryX = readViewStateHashNumber(
    initialHashStateValues[FLOODINGMAP_HASH_KEYS.QUERY_X]
  );
  const initialQueryY = readViewStateHashNumber(
    initialHashStateValues[FLOODINGMAP_HASH_KEYS.QUERY_Y]
  );
  const restoredQueryPosition = readRestoredQueryPosition(
    initialQueryX,
    initialQueryY
  );

  const initialEnviroMetricState = useMemo(
    () => ({
      ...config.initialState,
      featureInfoModeActivated: Boolean(restoredQueryPosition),
      currentFeatureInfoPosition: restoredQueryPosition,
    }),
    [restoredQueryPosition]
  );

  const homeCenter = useMemo(
    () =>
      [DEFAULT_HOME_VIEW_REF.lat, DEFAULT_HOME_VIEW_REF.lng] as [
        number,
        number
      ],
    []
  );

  const homeLeafletZoom = DEFAULT_HOME_VIEW_REF.zoom ?? 18;

  return {
    homeCenter,
    homeLeafletZoom,
    initialEnviroMetricState,
  };
};
