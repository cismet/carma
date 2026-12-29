import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { isEqual } from "lodash";

import type { FeatureInfo } from "@carma-mapping/utils";
import type { FeatureInfoState } from "@carma-appframeworks/portals";
import type { RootState } from "..";

// TODO: move to constants/config;
const EMPTY_INFO_TEXT = "";
const NOTHING_FOUND_INFO_TEXT =
  "Auf die Karte klicken um die Sachdatenabfrage zu starten.";

/**
 * The layer an info box element came from. A vector hit keeps the style layer
 * it was picked on, which knows its layer; the placeholder shown for a layer
 * without data has an id of its own, so the id is only the fallback.
 */
const getOwnerLayerId = (feature: FeatureInfo): string | undefined => {
  const { sourceFeature, id } = feature as FeatureInfo & {
    sourceFeature?: { layer?: { metadata?: Record<string, unknown> } };
  };
  const layerId = sourceFeature?.layer?.metadata?.["layer-id"];
  if (typeof layerId === "string") {
    return layerId;
  }
  return typeof id === "string" ? id : undefined;
};

// A feature built from a vector hit (createVectorFeature); its properties come
// from the layer's InfoBox mapping, so they are open-ended.
export type VectorFeatureInfo = FeatureInfo & {
  vectorId?: string | number;
  properties: FeatureInfo["properties"] & Record<string, any>;
};

type GeoportalFeatureInfoState = FeatureInfoState & {
  /**
   * All features of one source under the clicked point (e.g. overlapping
   * cracks), topmost first. The selected feature is one of them; the info box
   * steps through them. Empty when the click hit a single feature.
   */
  overlappingFeatures: VectorFeatureInfo[];
};

// Without a feature id of their own two features of one layer cannot be told
// apart (a building of a 3D tileset whose style names no id property), so they
// never count as the same one.
const isSameFeature = (a: VectorFeatureInfo, b: VectorFeatureInfo) =>
  a.vectorId != null &&
  a.id === b.id &&
  a.vectorId === b.vectorId &&
  a.sourceFeature?.source === b.sourceFeature?.source;

export const findOverlappingIndex = (
  overlappingFeatures: VectorFeatureInfo[],
  feature: VectorFeatureInfo | null
) =>
  feature
    ? overlappingFeatures.findIndex((f) => isSameFeature(f, feature))
    : -1;

// A selection from outside the group (other click, search, panorama hop,
// layer removal) ends the stepping.
const setSelection = (
  state: GeoportalFeatureInfoState,
  feature: FeatureInfo | null
) => {
  state.selectedFeature = feature;
  if (
    findOverlappingIndex(
      state.overlappingFeatures,
      feature as VectorFeatureInfo | null
    ) < 0
  ) {
    state.overlappingFeatures = [];
  }
};

const initialState: GeoportalFeatureInfoState = {
  overlappingFeatures: [],
  features: [],
  infoText: EMPTY_INFO_TEXT,
  nothingFoundIDs: [],
  preferredLayerId: "",
  preferredVectorLayerId: undefined,
  secondaryInfoBoxElements: [],
  selectedFeature: null,
  vectorInfo: undefined,
  vectorInfos: [],
  loading: false,
  completedVectorLayers: [],
  triggerSelectionById: null,
};

const slice = createSlice({
  name: "features",
  initialState,
  reducers: {
    addFeature(state, action: PayloadAction<FeatureInfo>) {
      state.features.push(action.payload);
    },

    addCompletedVectorLayer(state, action: PayloadAction<string>) {
      if (!state.completedVectorLayers.includes(action.payload)) {
        state.completedVectorLayers.push(action.payload);
      }
    },

    clearCompletedVectorLayers(state) {
      state.completedVectorLayers = [];
    },
    setFeatures(state, action: PayloadAction<FeatureInfo[]>) {
      state.features = action.payload;
    },
    clearFeatures(state) {
      state.features = [];
    },

    setSelectedFeature(state, action: PayloadAction<FeatureInfo | null>) {
      setSelection(state, action.payload);
    },
    setOverlappingFeatures(
      state,
      action: PayloadAction<VectorFeatureInfo[]>
    ) {
      state.overlappingFeatures =
        action.payload.length > 1 ? action.payload : [];
    },
    updateInfoElementsAfterRemovingFeature(
      state,
      action: PayloadAction<string>
    ) {
      const id = action.payload;
      if (state.selectedFeature?.id === id) {
        setSelection(state, null);

        if (state.secondaryInfoBoxElements.length > 0) {
          const selectedFeature = state.secondaryInfoBoxElements[0];
          setSelection(state, selectedFeature);
          state.secondaryInfoBoxElements =
            state.secondaryInfoBoxElements.filter(
              (f) => f.id !== selectedFeature.id
            );
        }
      } else {
        state.secondaryInfoBoxElements = state.secondaryInfoBoxElements.filter(
          (f) => f.id !== id
        );
      }
    },
    /**
     * Drops what the info box shows of layers that left the map, whichever way
     * they left: the next remaining element moves up into the selection.
     */
    dropInfoElementsOfLayers(state, action: PayloadAction<string[]>) {
      const removedIds = new Set(action.payload);
      const isOfRemovedLayer = (feature: FeatureInfo) => {
        const ownerId = getOwnerLayerId(feature);
        return ownerId !== undefined && removedIds.has(ownerId);
      };
      const remaining = state.secondaryInfoBoxElements.filter(
        (feature) => !isOfRemovedLayer(feature)
      );
      if (state.selectedFeature && isOfRemovedLayer(state.selectedFeature)) {
        setSelection(state, remaining[0] ?? null);
        state.secondaryInfoBoxElements = remaining.slice(1);
        return;
      }
      if (remaining.length !== state.secondaryInfoBoxElements.length) {
        state.secondaryInfoBoxElements = remaining;
      }
    },
    clearSelectedFeature(state) {
      setSelection(state, null);
    },

    addNothingFoundID(state, action: PayloadAction<string>) {
      state.nothingFoundIDs.push(action.payload);
    },
    removeNothingFoundID(state, action: PayloadAction<string>) {
      state.nothingFoundIDs = state.nothingFoundIDs.filter(
        (id) => id !== action.payload
      );
    },
    clearNothingFoundIDs(state) {
      state.nothingFoundIDs = [];
    },

    setVectorInfo(state, action: PayloadAction<FeatureInfo | undefined>) {
      state.vectorInfo = action.payload;
    },

    addVectorInfo(state, action: PayloadAction<FeatureInfo>) {
      state.vectorInfos.push(action.payload);
    },

    removeVectorInfo(state, action: PayloadAction<string>) {
      state.vectorInfos = state.vectorInfos.filter(
        (info) => info.id !== action.payload
      );
    },
    clearVectorInfos(state) {
      state.vectorInfos = [];
    },

    // InfoText
    setInfoText(state, action: PayloadAction<string>) {
      state.infoText = action.payload;
    },
    setInfoTextToNothingFound(state) {
      state.infoText = NOTHING_FOUND_INFO_TEXT;
    },
    clearInfoText(state) {
      state.infoText = EMPTY_INFO_TEXT;
    },

    // PreferredLayerId
    setPreferredLayerId(state, action: PayloadAction<string>) {
      state.preferredLayerId = action.payload;
    },

    setPreferredVectorLayerId(state, action: PayloadAction<number>) {
      state.preferredVectorLayerId = action.payload;
    },

    // SecondaryInfoBoxElements
    setSecondaryInfoBoxElements(state, action: PayloadAction<FeatureInfo[]>) {
      state.secondaryInfoBoxElements = action.payload;
    },
    updateSecondaryInfoBoxElements(state, action: PayloadAction<FeatureInfo>) {
      const feature = action.payload;
      state.secondaryInfoBoxElements = state.features.filter(
        (f) => !isEqual(f, feature)
      );
    },
    removeSecondaryInfoBoxElement(state, action: PayloadAction<FeatureInfo>) {
      const feature = action.payload;
      state.secondaryInfoBoxElements = state.secondaryInfoBoxElements.filter(
        (f) => !isEqual(f, feature)
      );
    },
    moveFeatureToEnd(state, action: PayloadAction<FeatureInfo>) {
      const feature = action.payload;
      state.secondaryInfoBoxElements.push(feature);
    },
    moveFeatureToFront(state, action: PayloadAction<FeatureInfo>) {
      const feature = action.payload;
      state.secondaryInfoBoxElements.unshift(feature);
    },
    clearSecondaryInfoBoxElements(state) {
      state.secondaryInfoBoxElements = [];
    },
    setLoading(state, action: PayloadAction<boolean>) {
      state.loading = action.payload;
    },

    setTriggerSelectionById(state, action: PayloadAction<string | null>) {
      state.triggerSelectionById = action.payload;
    },
    clearTriggerSelectionById(state) {
      state.triggerSelectionById = null;
    },
  },
});

// Export actions grouped by related state properties
export const {
  setFeatures,
  addFeature,
  clearFeatures,

  setSelectedFeature,
  setOverlappingFeatures,
  updateInfoElementsAfterRemovingFeature,
  dropInfoElementsOfLayers,
  clearSelectedFeature,

  addNothingFoundID,
  removeNothingFoundID,
  clearNothingFoundIDs,

  setVectorInfo,

  addVectorInfo,
  removeVectorInfo,
  clearVectorInfos,

  addCompletedVectorLayer,
  clearCompletedVectorLayers,

  setInfoText,
  setInfoTextToNothingFound,
  clearInfoText,

  setPreferredLayerId,
  setPreferredVectorLayerId,

  setSecondaryInfoBoxElements,
  updateSecondaryInfoBoxElements,
  removeSecondaryInfoBoxElement,
  moveFeatureToEnd,
  moveFeatureToFront,
  clearSecondaryInfoBoxElements,
  setLoading,
  setTriggerSelectionById,
  clearTriggerSelectionById,
} = slice.actions;

export const getFeatures = (state: RootState) => state.features.features;
export const getSelectedFeature = (state: RootState) =>
  state.features.selectedFeature;
export const getOverlappingFeatures = (state: RootState) =>
  state.features.overlappingFeatures;
export const getInfoText = (state: RootState) => state.features.infoText;
export const getNothingFoundIDs = (state: RootState) =>
  state.features.nothingFoundIDs;
export const getPreferredLayerId = (state: RootState) =>
  state.features.preferredLayerId;
export const getPreferredVectorLayerId = (state: RootState) =>
  state.features.preferredVectorLayerId;
export const getSecondaryInfoBoxElements = (state: RootState) =>
  state.features.secondaryInfoBoxElements;
export const getVectorInfo = (state: RootState) => state.features.vectorInfo;
export const getVectorInfos = (state: RootState) => state.features.vectorInfos;
export const getLoading = (state: RootState) => state.features.loading;
export const getCompletedVectorLayers = (state: RootState) =>
  state.features.completedVectorLayers;
export const getTriggerSelectionById = (state: RootState) =>
  state.features.triggerSelectionById;

export default slice.reducer;
