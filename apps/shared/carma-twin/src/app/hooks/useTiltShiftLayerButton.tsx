import { useDispatch, useSelector } from "react-redux";

import {
  TILT_SHIFT_LAYER_ID,
  TILT_SHIFT_TOOLS_INTERACTION_ID,
  useTiltShiftLayerRow,
} from "@carma-mapping/addons";

import {
  appendLayer,
  getActiveInteractionButtonID,
  getActiveInteractionLayerID,
  getLayers,
  removeLayer,
  updateLayer,
  setActiveInteractionButtonID,
  setActiveInteractionLayerID,
} from "../store/slices/mapping";

export { TILT_SHIFT_LAYER_ID };

export function useTiltShiftLayerButton() {
  const dispatch = useDispatch();
  const layers = useSelector(getLayers);
  const activeInteractionLayerID = useSelector(getActiveInteractionLayerID);
  const activeInteractionButtonID = useSelector(getActiveInteractionButtonID);

  useTiltShiftLayerRow({
    hasRow: layers.some((layer) => layer.id === TILT_SHIFT_LAYER_ID),
    // the row's icon is blue while the ribbon is up and black while it is not
    panelOpen:
      activeInteractionLayerID === TILT_SHIFT_LAYER_ID &&
      activeInteractionButtonID === TILT_SHIFT_TOOLS_INTERACTION_ID,
    onAdd: (layer) => {
      dispatch(appendLayer(layer));
      // open the sliders right away: the look is there to be tuned
      dispatch(setActiveInteractionLayerID(layer.id));
      dispatch(setActiveInteractionButtonID(TILT_SHIFT_TOOLS_INTERACTION_ID));
    },
    // the row carries the blur readout, so it goes stale on every slider move
    onUpdate: (layer) => dispatch(updateLayer(layer)),
    onRemove: (id) => {
      dispatch(removeLayer(id));
      // the ribbon hangs off the row that just went away
      dispatch(setActiveInteractionLayerID(null));
      dispatch(setActiveInteractionButtonID(null));
    },
  });
}
