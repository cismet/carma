import { useContext } from "react";

import { EnviroMetricMapContext } from "@carma-appframeworks/envirometrics";

import { HGK_KEYS } from "../config/app.config";
import {
  useFeatureInfo3d,
  useFeatureInfoQueryHashSync,
  useRestoreFeatureInfoQuery,
} from "../hooks/feature-info";
import { useFlooding3d } from "../hooks/useFlooding3d";
import { useFloodWater3d } from "../hooks/useFloodWater3d";
import { useNotesInteraction } from "./notes-layer";

/**
 * Context-reading child of EnvirometricsMap: the feature info query in the
 * url, the notes' clicks, and in 3D the model's water and the staff gauge.
 */
export const StateAwareChildren = () => {
  const { controlState } = useContext(EnviroMetricMapContext);
  const isHWS = Boolean(controlState.customInfoBoxToggleState);

  const { map, is3d } = useFlooding3d();
  const map3d = is3d ? map : null;

  useRestoreFeatureInfoQuery();
  useFeatureInfoQueryHashSync();
  useFeatureInfo3d(map3d);

  useNotesInteraction(
    is3d ? null : map,
    isHWS && controlState.selectedSimulation !== 2
  );

  // the model's water of the chosen scenario in 3D
  const scenarioKeys = HGK_KEYS[controlState.selectedSimulation as 0 | 1 | 2];
  const scenarioKey =
    isHWS && "hws" in scenarioKeys ? scenarioKeys.hws : scenarioKeys?.noHws;
  useFloodWater3d(map3d, scenarioKey);

  return null;
};
