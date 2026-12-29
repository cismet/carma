import { useDispatch, useSelector } from "react-redux";

import {
  SITE_PLAN_LAYER_ID,
  SITE_PLAN_TOOLS_INTERACTION_ID,
  useSitePlanLayerRow,
} from "@carma-mapping/addons";

import {
  appendLayer,
  getActiveInteractionButtonID,
  getActiveInteractionLayerID,
  getLayers,
  removeLayer,
  setActiveInteractionButtonID,
  setActiveInteractionLayerID,
  updateLayer,
} from "../store/slices/mapping";

export function useSitePlanLayerButton() {
  const dispatch = useDispatch();
  const layers = useSelector(getLayers);
  const activeInteractionLayerID = useSelector(getActiveInteractionLayerID);
  const activeInteractionButtonID = useSelector(getActiveInteractionButtonID);

  useSitePlanLayerRow({
    hasRow: layers.some((layer) => layer.id === SITE_PLAN_LAYER_ID),
    panelOpen:
      activeInteractionLayerID === SITE_PLAN_LAYER_ID &&
      activeInteractionButtonID === SITE_PLAN_TOOLS_INTERACTION_ID,
    // the ribbon stays closed, it would cover the plan's upper handles
    onAdd: (layer) => dispatch(appendLayer(layer)),
    onUpdate: (layer) => dispatch(updateLayer(layer)),
    onRemove: (id) => {
      dispatch(removeLayer(id));
      // only the row's own ribbon closes, another layer's stays up
      if (activeInteractionLayerID === id) {
        dispatch(setActiveInteractionLayerID(null));
        dispatch(setActiveInteractionButtonID(null));
      }
    },
  });
}
