import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";

import { useSitePlanActions } from "@carma-mapping/addons";
import type { FeatureInfo } from "@carma-mapping/utils";

import {
  getSelectedFeature,
  setSelectedFeature,
} from "../store/slices/features";

/** not the id of the layer row: that one is taken off and put back for a new plan */
export const SITE_PLAN_FEATURE_ID = "site-plan";

/**
 * Stands for the plan in the store. Sharing the map sends the selected feature
 * along, and the plan's file name can name an owner, so `FeatureInfoBox` takes
 * the texts from the addon's channel instead.
 */
const SITE_PLAN_FEATURE: FeatureInfo = {
  id: SITE_PLAN_FEATURE_ID,
  showMarker: false,
  properties: { header: "Lageplan", title: "Lageplan" },
};

/**
 * Shows the selected site plan in the geoportal's info box, and deselects it
 * when the box moved on. Same shape as `useFlowFieldInfoBox`.
 */
export function useSitePlanInfoBox() {
  const dispatch = useDispatch();
  const selectedFeature = useSelector(getSelectedFeature);
  const { info, isSelected, deselect } = useSitePlanActions();
  const hasPlan = info !== null;

  const boxShowsPlan = selectedFeature?.id === SITE_PLAN_FEATURE_ID;
  /** whether the box has shown the plan yet; the store lags a render */
  const shownRef = useRef(false);
  if (boxShowsPlan) {
    shownRef.current = true;
  }
  if (!isSelected) {
    shownRef.current = false;
  }

  useEffect(() => {
    if (isSelected) {
      dispatch(setSelectedFeature(SITE_PLAN_FEATURE));
    }
  }, [dispatch, isSelected]);

  // the plan was taken off the map
  useEffect(() => {
    if (!hasPlan && boxShowsPlan) {
      dispatch(setSelectedFeature(null));
    }
  }, [dispatch, hasPlan, boxShowsPlan]);

  // the box was closed, or shows something else now
  useEffect(() => {
    if (isSelected && !boxShowsPlan && shownRef.current) {
      deselect();
    }
  }, [isSelected, boxShowsPlan, deselect]);
}

/** Mounts the hook where it stays mounted while the controls are hidden. */
export const SitePlanInfoBoxSync = () => {
  useSitePlanInfoBox();
  return null;
};
