import { useContext } from "react";

import {
  EnviroMetricMapContext,
  useEnvirometrics3d,
} from "@carma-appframeworks/envirometrics";

import { HGK_KEYS } from "../config/app.config";
import {
  useFeatureInfo3d,
  useFeatureInfoQueryHashSync,
  useRestoreFeatureInfoQuery,
} from "../hooks/feature-info";
import { useFloodWater3d } from "../hooks/useFloodWater3d";
import { useNotesInteraction } from "./notes-layer";

/**
 * Context-reading child of EnvirometricsMap: the feature info query in the
 * url, the notes' clicks, and the 3D view of the model. In 3D the 2D model
 * layers are off; the water surface of the chosen scenario shows the model
 * on every background, and a query puts a staff gauge on the spot.
 */
export const StateAwareChildren = () => {
  const { controlState } = useContext(EnviroMetricMapContext);
  const isHWS = Boolean(controlState.customInfoBoxToggleState);

  const view3d = useEnvirometrics3d();
  const map = view3d?.map ?? null;
  const map3d = view3d?.is3d ? map : null;

  useRestoreFeatureInfoQuery();
  useFeatureInfoQueryHashSync();

  useNotesInteraction(map, isHWS && controlState.selectedSimulation !== 2);

  // the model's water of the chosen scenario
  const scenarioKeys = HGK_KEYS[controlState.selectedSimulation as 0 | 1 | 2];
  const scenarioKey =
    isHWS && "hws" in scenarioKeys ? scenarioKeys.hws : scenarioKeys?.noHws;
  useFloodWater3d(map3d, scenarioKey);
  useFeatureInfo3d(map3d);

  return null;
};
