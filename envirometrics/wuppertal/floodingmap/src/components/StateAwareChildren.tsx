import { useContext } from "react";

import {
  EnviroMetricMapContext,
  useEnvirometrics3d,
} from "@carma-appframeworks/envirometrics";

import {
  useFeatureInfoQueryHashSync,
  useRestoreFeatureInfoQuery,
} from "../hooks/feature-info";
import { useNotesInteraction } from "./notes-layer";

/**
 * Context-reading child of EnvirometricsMap: the feature info query in the
 * url and the notes' clicks. In 3D the model layers lie on the ground as in
 * 2D (geoportal 1.5 behaviour); the 3D water surface and the staff gauge
 * (useFloodWater3d, useFeatureInfo3d) are not mounted.
 */
export const StateAwareChildren = () => {
  const { controlState } = useContext(EnviroMetricMapContext);
  const isHWS = Boolean(controlState.customInfoBoxToggleState);

  const map = useEnvirometrics3d()?.map ?? null;

  useRestoreFeatureInfoQuery();
  useFeatureInfoQueryHashSync();

  useNotesInteraction(map, isHWS && controlState.selectedSimulation !== 2);

  return null;
};
