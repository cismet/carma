import { FC, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

import type { Layer, LayerGroup } from "@carma-mapping/layers";
import { isLayerGroup } from "@carma-mapping/layers";

import {
  changeVisibility,
  getActiveInteractionButtonID,
  getActiveInteractionLayerID,
  getLayerStack,
  getLayers,
  setActiveInteractionButtonID,
  setActiveInteractionLayerID,
} from "../../store/slices/mapping";
import { useFilterBackground } from "./useFilterBackground";
import FilterBackdrop from "./FilterBackdrop";
import {
  ADDON_INTERACTION_COMPONENTS,
  COMPARING_TOOLS_INTERACTION_ID,
  ComparingPanel,
  MEASUREMENT3D_SAVE_INTERACTION_ID,
  SHADOW_TOOLS_INTERACTION_ID,
  TargetAddonHost,
  resolveActiveTargetAddon,
} from "@carma-mapping/addons";
import LayerFilterControl, {
  hasLayerFilterControl,
} from "./LayerFilterControl";
import SaveMeasurements from "./SaveMeasurements";
import SaveMeasurement3dAnnotations from "./SaveMeasurement3dAnnotations";
import MeasurementDrawTools from "./MeasurementDrawTools";

/**
 * The comparison's control pane with the things it cannot do itself: dragging a
 * layer into a window switches it on when it was off, and Escape closes the
 * pane. Both reach into this app's state. Opened from the transient
 * `__comparing__` row; a saved comparison has no pane.
 */
const ComparingInteractionPanel = ({
  layer,
}: {
  layer: { id: string; type?: string };
}) => {
  const dispatch = useDispatch();
  return (
    <ComparingPanel
      layer={layer}
      onLayerVisibilityChange={(id, visible) =>
        dispatch(changeVisibility({ id, visible }))
      }
      onClose={() => {
        dispatch(setActiveInteractionButtonID(null));
        dispatch(setActiveInteractionLayerID(null));
      }}
    />
  );
};

const INTERACTION_COMPONENTS: Record<string, FC<{ layer: Layer }>> = {
  ...ADDON_INTERACTION_COMPONENTS,
  [MEASUREMENT3D_SAVE_INTERACTION_ID]: SaveMeasurement3dAnnotations,
  "save-measurements": SaveMeasurements,
  "measurement-draw-tools": MeasurementDrawTools,
  [COMPARING_TOOLS_INTERACTION_ID]: ComparingInteractionPanel,
};

/**
 * Panels that a press anywhere outside them closes. Exempt are the panel
 * itself, its layer's whole row (the readout toggles the panel, the title opens
 * the info view beside it), the info view, and antd portals (date picker,
 * dropdowns) that belong to controls inside the panel.
 */
const CLOSE_ON_OUTSIDE_PRESS: ReadonlySet<string> = new Set([
  SHADOW_TOOLS_INTERACTION_ID,
]);

const INTERACTION_PANEL_ATTRIBUTE = "data-interaction-panel";

const useCloseOnOutsidePress = (
  layerId: string | null,
  interactionId: string | null
) => {
  const dispatch = useDispatch();
  const closes =
    !!layerId && !!interactionId && CLOSE_ON_OUTSIDE_PRESS.has(interactionId);

  useEffect(() => {
    if (!closes) return;
    const rowId = `layer-${layerId}`;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (
        target?.closest?.(
          `[${INTERACTION_PANEL_ATTRIBUTE}], .secondary-view, .ant-dropdown, .ant-picker-dropdown`
        ) ||
        document.getElementById(rowId)?.contains(target)
      ) {
        return;
      }
      dispatch(setActiveInteractionButtonID(null));
      dispatch(setActiveInteractionLayerID(null));
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [closes, dispatch, interactionId, layerId]);
};

export const InteractionContent: FC<{
  layer: Layer;
  showFilterLabel?: boolean;
}> = ({ layer, showFilterLabel }) => {
  const activeInteractionButtonID = useSelector(getActiveInteractionButtonID);

  const InteractionComponent = activeInteractionButtonID
    ? INTERACTION_COMPONENTS[activeInteractionButtonID]
    : undefined;

  if (InteractionComponent) {
    // marks the panel wherever it renders (also inside the info view on
    // narrow screens), so a press inside it does not count as outside
    return (
      <div {...{ [INTERACTION_PANEL_ATTRIBUTE]: "" }} className="contents">
        <InteractionComponent layer={layer} />
      </div>
    );
  }

  if (hasLayerFilterControl(layer)) {
    return (
      <>
        {showFilterLabel && <h5 className="pl-1.5 mb-1">Filter</h5>}
        <LayerFilterControl layer={layer} />
      </>
    );
  }

  return null;
};

const InteractionView = ({ isDragging }: { isDragging?: boolean }) => {
  const activeInteractionLayerID = useSelector(getActiveInteractionLayerID);
  const activeInteractionButtonID = useSelector(getActiveInteractionButtonID);
  const layers = useSelector(getLayers);
  const layerStack = useSelector(getLayerStack);
  const layer = layers.find((l) => l.id === activeInteractionLayerID);
  const group = layerStack.find(
    (entry): entry is LayerGroup =>
      isLayerGroup(entry) && entry.id === activeInteractionLayerID
  );

  const { validBg, filterRef, wrapperRef } = useFilterBackground(
    activeInteractionLayerID,
    isDragging
  );

  useCloseOnOutsidePress(activeInteractionLayerID, activeInteractionButtonID);

  const hasInteractionComponent = activeInteractionButtonID
    ? Boolean(INTERACTION_COMPONENTS[activeInteractionButtonID])
    : false;
  const showFilter = hasLayerFilterControl(layer);

  const groupAddon = resolveActiveTargetAddon(group, activeInteractionButtonID);
  // the same lookup for a single layer entry: a tool declared on one layer is
  // mounted here while its trigger is active, exactly as a group's tool is
  const layerAddon = resolveActiveTargetAddon(layer, activeInteractionButtonID);

  const content =
    group && groupAddon ? (
      <TargetAddonHost addon={groupAddon} target={group} />
    ) : layer && layerAddon ? (
      <TargetAddonHost addon={layerAddon} target={layer} />
    ) : layer && (hasInteractionComponent || showFilter) ? (
      <InteractionContent layer={layer} />
    ) : null;

  if (!content) {
    return null;
  }

  return (
    <div ref={wrapperRef} className="relative z-[998] pointer-events-none">
      {validBg && !isDragging && <FilterBackdrop bgData={validBg} />}
      <div className="pt-3 w-full flex items-center justify-center">
        <div ref={filterRef} className="relative z-10 pointer-events-auto">
          {content}
        </div>
      </div>
    </div>
  );
};

export default InteractionView;
