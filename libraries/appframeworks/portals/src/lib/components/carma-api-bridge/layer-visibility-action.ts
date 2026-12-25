import type { MappingPortalState } from "./useMapLayersAdapter";

/**
 * The action that hides or shows a layer. A permanent row (the app's own, like
 * the Schwebebahn) keeps the visitor's choice apart from its stack entry, which
 * is written over from that choice, so it needs the action its eye in the layer
 * list sends.
 */
export const layerVisibilityAction = (
  state: MappingPortalState,
  id: string,
  visible: boolean
) =>
  state.mapping?.layers?.find((layer) => layer.id === id)?.permanent
    ? {
        type: "mapping/setPermanentLayerHidden",
        payload: { id, hidden: !visible },
      }
    : { type: "mapping/changeVisibility", payload: { id, visible } };
