import { createSelector, createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";

import type {
  BackgroundLayer,
  Layer,
  LayerFilterInfo,
  LayerGroup,
  LayerStackEntry,
  SavedLayerConfig,
  ToolEntry,
} from "@carma-mapping/layers";
import {
  entryHasInfoView,
  findStackEntryByLayerId,
  flattenLayerStack,
  isLayerGroup,
} from "@carma-mapping/layers";
import {
  SELECTED_LAYER_INDEX,
  SelectionItem,
  type MappingState,
} from "@carma-appframeworks/portals";

import { extractCarmaConfig } from "@carma-commons/utils";
import { isAlwaysOnTop } from "@carma-mapping/addons";

import { RootState } from "..";
import {
  dropUnrestorableRows,
  stripInteractionButtons,
} from "../persisted-layer-stack";
import { shouldShowAdhocLayerIn2dLayerList } from "../../helper/adhoc-feature-utils";
import {
  backgroundLayerCatalog,
  DEFAULT_BACKGROUND_LAYER_ID,
  DEFAULT_BACKGROUND_SELECTED_LAYER_ID,
} from "../../config";
import {
  backgroundConfig,
  toBackgroundLayer,
} from "../../config/backgroundConfig";

type MapLibreMapEntry = {
  id: string;
  map: any;
};

const defaultOpacity = 0.2;

type GeoportalMappingState = Omit<MappingState, "layers"> & {
  layers: LayerStackEntry[];
  /**
   * The base map chosen inside each background category, keyed by category id.
   * `backgroundLayer` is the one of the active category, with its `id` swapped
   * for the category id.
   */
  selectedByCategory: Record<string, BackgroundLayer>;
  /**
   * The index into the category's `libre3d` options picked in the maplibre
   * 3D mode; unset means the first.
   */
  selected3dByCategory: Record<string, number>;
  /**
   * opacity of the 3D models (LoD2, mesh) the maplibre 3D background draws,
   * per category; unset means the option's own default
   */
  background3dOpacityByCategory: Record<string, number>;
  /**
   * the top slider in maplibre 3D: scales the base map and the models of an
   * option whose models do not cover the base map
   */
  background3dMainOpacity: number;
  /**
   * Ids of the permanent rows the visitor has hidden. Their own row cannot
   * hold it: a permanent row is rebuilt from the config on every boot, so the
   * choice is kept here, where it is persisted, and the owning addon reads it
   * back through its channel.
   */
  hiddenPermanentLayers: string[];
};

/**
 * Where an entry sits in the stack. Besides an explicit `pinned`, the
 * "alwaysOnTop" tool pins a layer last, which is what keeps it above the layers
 * added after it, in the renderers and in the layer bar alike.
 */
export const getPinning = (entry: LayerStackEntry) =>
  isLayerGroup(entry)
    ? undefined
    : entry.pinned ?? (isAlwaysOnTop(entry) ? "last" : undefined);

/** the stack in pinning order, entries of one block keeping their order */
const applyPinning = (layers: LayerStackEntry[]): LayerStackEntry[] => [
  ...layers.filter((l) => getPinning(l) === "first"),
  ...layers.filter((l) => !getPinning(l)),
  ...layers.filter((l) => getPinning(l) === "last"),
];

/**
 * A row the app owns rather than the visitor, e.g. a default workflow's. It
 * survives every removal path, which is guarded here rather than in the layer
 * bar alone: "Alle Karteninhalte entfernen", loading a saved configuration and
 * the carma-map-api all reach the stack through these two reducers.
 */
const isPermanent = (entry: LayerStackEntry): boolean =>
  !isLayerGroup(entry) && entry.permanent === true;

const resolveStackTarget = (
  state: GeoportalMappingState,
  id: string
): LayerStackEntry | undefined => {
  const found = findStackEntryByLayerId(state.layers, id);
  return found?.member ?? found?.entry;
};

const resolveLayer = (
  state: GeoportalMappingState,
  id: string
): Layer | undefined => {
  const target = resolveStackTarget(state, id);
  return target && !isLayerGroup(target) ? target : undefined;
};

const shouldSkipEntryForSelection = (
  entry: LayerStackEntry | undefined
): boolean => {
  if (!entry) {
    return false;
  }
  if (!entryHasInfoView(entry)) {
    return true;
  }
  if (isLayerGroup(entry)) {
    return false;
  }
  return !shouldShowAdhocLayerIn2dLayerList(entry);
};

const initialSelectedByCategory: Record<string, BackgroundLayer> =
  Object.fromEntries(
    backgroundConfig.categories.map((category) => [
      category.id,
      toBackgroundLayer(category.defaultEntry ?? category.entries[0]),
    ])
  );

const initialState: GeoportalMappingState = {
  layers: [],
  hiddenPermanentLayers: [],
  savedLayerConfigs: [],
  selectedLayerIndex: SELECTED_LAYER_INDEX.NO_SELECTION,
  activeInteractionLayerID: null,
  activeInteractionButtonID: null,
  paleOpacityValue: defaultOpacity,
  maplibreMaps: [],
  layersIdle: false,
  backgroundLayers: backgroundLayerCatalog,

  selectedByCategory: initialSelectedByCategory,
  selected3dByCategory: {},
  background3dOpacityByCategory: {},
  background3dMainOpacity: 1,

  backgroundLayer: {
    ...toBackgroundLayer(DEFAULT_BACKGROUND_SELECTED_LAYER_ID),
    id: DEFAULT_BACKGROUND_LAYER_ID,
  },

  showLeftScrollButton: false,
  showRightScrollButton: false,
  showFullscreenButton: true,
  showHamburgerMenu: false,
  showLocatorButton: true,
  showMeasurementButton: true,

  focusMode: false,

  clickFromInfoView: false,
  startDrawing: false,
  configSelection: undefined,
};

const slice = createSlice({
  name: "mapping",
  initialState,
  reducers: {
    setLayers(state, action) {
      // A permanent layer is the app's own row and no stack the user or a URL
      // brings along carries it, so it is kept across a replacement.
      const incoming = action.payload as LayerStackEntry[];
      const incomingIds = new Set(incoming.map((entry) => entry.id));
      const kept = state.layers.filter(
        (entry) => isPermanent(entry) && !incomingIds.has(entry.id)
      );
      state.layers = applyPinning([...incoming, ...kept]);
    },
    appendLayer(state, action: PayloadAction<LayerStackEntry>) {
      const entry = action.payload;
      const pinning = getPinning(entry);
      if (pinning === "first") {
        const firstUnpinnedIndex = state.layers.findIndex(
          (l) => getPinning(l) !== "first"
        );
        state.layers.splice(
          firstUnpinnedIndex === -1 ? 0 : firstUnpinnedIndex,
          0,
          entry
        );
      } else if (pinning === "last") {
        state.layers.push(entry);
      } else {
        let lastPinnedIndex = -1;
        for (let i = state.layers.length - 1; i >= 0; i--) {
          if (getPinning(state.layers[i]) === "last") {
            lastPinnedIndex = i;
            break;
          }
        }
        if (lastPinnedIndex === -1) {
          state.layers.push(entry);
        } else {
          state.layers.splice(lastPinnedIndex, 0, entry);
        }
      }
    },
    /**
     * Hide or show a permanent row. Kept apart from `changeVisibility`, which
     * writes `visible` on the stack entry: the owning addon hands its row over
     * again on every readout change and would overwrite that.
     */
    setPermanentLayerHidden(
      state,
      action: PayloadAction<{ id: string; hidden: boolean }>
    ) {
      const { id, hidden } = action.payload;
      const kept = state.hiddenPermanentLayers.filter(
        (entryId) => entryId !== id
      );
      state.hiddenPermanentLayers = hidden ? [...kept, id] : kept;
    },
    updateLayer(state, action: PayloadAction<Layer>) {
      const layer = resolveLayer(state, action.payload.id);
      if (layer) {
        Object.assign(layer, action.payload);
        // the update may be what pins the layer: the catalog sync hands the
        // layer its tools after it is already on the map
        state.layers = applyPinning(state.layers);
      }
    },
    /**
     * A few fields of a layer or a group, patched in place. What the carma
     * api's `updateStackEntry` lands on: a workflow group's engine writes an
     * edited definition into the group's tools this way.
     */
    updateStackEntry(
      state,
      action: PayloadAction<{
        id: string;
        patch: { title?: string; visible?: boolean; tools?: unknown[] };
      }>
    ) {
      const target = resolveStackTarget(state, action.payload.id);
      if (target) {
        Object.assign(target, action.payload.patch);
      }
    },
    /**
     * A workflow layer out of layers already on the map: the named members
     * leave the top level (or the group they sit in) and become the new
     * group's layers, in stack order, and the group takes the place of the
     * last unpinned entry. One reducer, so the map never draws a member twice.
     */
    createWorkflowGroup(
      state,
      action: PayloadAction<{
        id: string;
        title: string;
        description?: string;
        icon?: string;
        memberIds: string[];
        tool: ToolEntry;
      }>
    ) {
      const { id, title, description, icon, memberIds, tool } = action.payload;
      const wanted = new Set(memberIds);
      const members: Layer[] = [];
      const remaining: LayerStackEntry[] = [];
      for (const entry of state.layers) {
        if (isLayerGroup(entry)) {
          const taken = entry.layers.filter((member) => wanted.has(member.id));
          if (taken.length === 0) {
            remaining.push(entry);
            continue;
          }
          members.push(...taken);
          const left = entry.layers.filter((member) => !wanted.has(member.id));
          if (left.length > 0) {
            remaining.push({ ...entry, layers: left });
          }
          continue;
        }
        if (wanted.has(entry.id)) {
          members.push(entry);
          continue;
        }
        remaining.push(entry);
      }
      if (members.length === 0) {
        return;
      }
      const group: LayerGroup = {
        type: "group",
        id,
        title,
        ...(description ? { description } : {}),
        ...(icon ? { icon } : {}),
        visible: true,
        opacity: 1,
        tools: [tool],
        layers: members,
      };
      state.layers = applyPinning([...remaining, group]);
    },
    /**
     * `force` is the owner's way out: an addon whose engine is no longer
     * mounted takes its own permanent row down, where every visitor-facing
     * path is refused. Plain string payloads keep working.
     */
    removeLayer(
      state,
      action: PayloadAction<string | { id: string; force?: boolean }>
    ) {
      const { id, force = false } =
        typeof action.payload === "string"
          ? { id: action.payload, force: false }
          : action.payload;
      const found = findStackEntryByLayerId(state.layers, id);
      const target = found?.member ?? found?.entry;
      if (!force && target && isPermanent(target)) {
        return;
      }
      const selectedId =
        state.selectedLayerIndex >= 0
          ? state.layers[state.selectedLayerIndex]?.id
          : undefined;
      let newLayers = state.layers;
      if (found?.member) {
        const group = found.entry as LayerGroup;
        const remainingMembers = group.layers.filter(
          (member) => member.id !== id
        );
        newLayers =
          remainingMembers.length > 0
            ? state.layers.map((entry, index) =>
                index === found.index
                  ? { ...group, layers: remainingMembers }
                  : entry
              )
            : state.layers.filter((_, index) => index !== found.index);
      } else {
        // a group id removes the whole group, taking its members with it
        newLayers = state.layers.filter((entry) => entry.id !== id);
      }
      // removing an entry before the selection shifts it, so follow it by id
      const selectedNewIndex =
        selectedId !== undefined
          ? newLayers.findIndex((entry) => entry.id === selectedId)
          : -1;
      if (selectedNewIndex >= 0) {
        state.selectedLayerIndex = selectedNewIndex;
      } else if (state.selectedLayerIndex > newLayers.length - 1) {
        state.selectedLayerIndex = newLayers.length - 1;
      }
      const selectedEntry =
        state.selectedLayerIndex >= 0
          ? newLayers[state.selectedLayerIndex]
          : undefined;
      if (selectedEntry && !entryHasInfoView(selectedEntry)) {
        state.selectedLayerIndex = SELECTED_LAYER_INDEX.NO_SELECTION;
      }
      state.layers = newLayers;
      state.maplibreMaps = state.maplibreMaps.filter(
        (entry) => entry.id !== action.payload
      );
      if (state.activeInteractionLayerID === action.payload) {
        state.activeInteractionLayerID = null;
        state.activeInteractionButtonID = null;
      }
    },
    removeLastLayer(state) {
      const newLayers = state.layers.slice(0, -1);
      state.layers = newLayers;
    },

    appendSavedLayerConfig(state, action: PayloadAction<SavedLayerConfig>) {
      let newLayers = state.savedLayerConfigs;
      newLayers.push(action.payload);
      state.savedLayerConfigs = newLayers;
    },
    deleteSavedLayerConfig(state, action: PayloadAction<string>) {
      let newLayers = state.savedLayerConfigs;
      newLayers = newLayers.filter((obj) => {
        return obj.id !== action.payload;
      });
      state.savedLayerConfigs = newLayers;
    },

    changeBackgroundOpacity(state, action) {
      const selected = state.selectedByCategory[state.backgroundLayer.id];
      if (selected) {
        selected.opacity = action.payload.opacity;
      }
      state.backgroundLayer.opacity = action.payload.opacity;
      if (action.payload.opacity === 1) {
        state.focusMode = false;
      }
    },

    changePaleOpacity(state, action) {
      state.paleOpacityValue = action.payload.paleOpacityValue;
    },

    changeOpacity(state, action) {
      const target = resolveStackTarget(state, action.payload.id);
      if (target) {
        target.opacity = action.payload.opacity;
        if (!isLayerGroup(target)) {
          target.opacitySetByUser = true;
        }
      }
    },
    /** whether a layer also colours the buildings standing on the 3D map */
    changeColoursBuildings(
      state,
      action: PayloadAction<{ id: string; coloursBuildings: boolean }>
    ) {
      const layer = resolveLayer(state, action.payload.id);
      if (layer) {
        layer.coloursBuildings = action.payload.coloursBuildings;
      }
    },
    changeBackgroundVisibility(state, action: PayloadAction<boolean>) {
      if (!action.payload) {
        state.focusMode = true;
      }
      state.backgroundLayer.visible = action.payload;
    },

    changeVisibility(
      state,
      action: PayloadAction<{ id: string; visible: boolean }>
    ) {
      if (action.payload.id === state.backgroundLayer.id) {
        state.backgroundLayer.visible = action.payload.visible;
      }
      // a group id hides the whole group, a member id only that member
      const target = resolveStackTarget(state, action.payload.id);
      if (target) {
        target.visible = action.payload.visible;
      }
    },

    toggleUseInFeatureInfo(state, action) {
      const layer = resolveLayer(state, action.payload.id);
      if (layer) {
        layer.useInFeatureInfo = !layer.useInFeatureInfo;
      }
    },

    setLayerFilterInfo(
      state,
      action: PayloadAction<{ id: string; filterInfo: LayerFilterInfo }>
    ) {
      const { id, filterInfo } = action.payload;
      const layer = resolveLayer(state, id);
      if (layer) {
        layer.filterInfo = filterInfo;
      }
    },

    setLayerFilterState(
      state,
      action: PayloadAction<{
        id: string;
        filterState: Record<string, boolean>;
      }>
    ) {
      const { id, filterState } = action.payload;
      const layer = resolveLayer(state, id);
      if (layer) {
        layer.filterState = filterState;
      }
    },

    setLayerDynamicStylingSelection(
      state,
      action: PayloadAction<{
        id: string;
        configIndex: number;
        selection: string;
      }>
    ) {
      const { id, configIndex, selection } = action.payload;
      const layer = resolveLayer(state, id);
      if (layer) {
        const prev =
          typeof layer.dynamicStylingSelection === "object" &&
          layer.dynamicStylingSelection !== null
            ? layer.dynamicStylingSelection
            : {};
        layer.dynamicStylingSelection = { ...prev, [configIndex]: selection };
      }
    },

    updateLayerFromLayerInfo(
      state,
      action: PayloadAction<{
        id: string;
        layerInfo: Record<string, unknown>;
        carmaConf?: Record<string, unknown>;
      }>
    ) {
      const { id, layerInfo, carmaConf } = action.payload;
      const layer = resolveLayer(state, id);
      if (!layer) {
        return;
      }

      layer.layerInfo = { ...layer.layerInfo, ...layerInfo };

      const directKeys = ["title", "description"] as const;
      for (const key of directKeys) {
        if (typeof layerInfo[key] === "string") {
          layer[key] = layerInfo[key] as string;
        }
      }

      if (Array.isArray(layerInfo.keywords)) {
        const conf = extractCarmaConfig(layerInfo.keywords as string[]);
        if (conf) {
          layer.conf = { ...layer.conf, ...conf };
        }
      }

      if (carmaConf && typeof carmaConf === "object") {
        layer.conf = {
          ...layer.conf,
          ...(carmaConf as Record<
            string,
            string | string[] | boolean | Record<string, { layers: string[] }>
          >),
        };
      }
    },

    setSelectedLayerIndex(state, action) {
      state.selectedLayerIndex = action.payload;
    },
    setSelectedLayerIndexBackgroundLayer(state) {
      state.selectedLayerIndex = SELECTED_LAYER_INDEX.BACKGROUND_LAYER;
    },
    setSelectedLayerIndexNoSelection(state) {
      state.selectedLayerIndex = SELECTED_LAYER_INDEX.NO_SELECTION;
    },
    setNextSelectedLayerIndex(state) {
      let newIndex = state.selectedLayerIndex + 1;
      while (
        newIndex < state.layers.length &&
        shouldSkipEntryForSelection(state.layers[newIndex])
      ) {
        newIndex += 1;
      }
      if (newIndex >= state.layers.length) {
        state.selectedLayerIndex = SELECTED_LAYER_INDEX.BACKGROUND_LAYER;
      } else {
        state.selectedLayerIndex = newIndex;
      }
    },
    setPreviousSelectedLayerIndex(state) {
      let newIndex = state.selectedLayerIndex - 1;
      while (
        newIndex >= 0 &&
        shouldSkipEntryForSelection(state.layers[newIndex])
      ) {
        newIndex -= 1;
      }
      if (newIndex < SELECTED_LAYER_INDEX.BACKGROUND_LAYER) {
        let wrapIndex = state.layers.length - 1;
        while (
          wrapIndex >= 0 &&
          shouldSkipEntryForSelection(state.layers[wrapIndex])
        ) {
          wrapIndex -= 1;
        }
        state.selectedLayerIndex =
          wrapIndex >= 0 ? wrapIndex : SELECTED_LAYER_INDEX.BACKGROUND_LAYER;
      } else {
        state.selectedLayerIndex = newIndex;
      }
    },

    setActiveInteractionLayerID(state, action) {
      if (state.activeInteractionLayerID !== action.payload) {
        state.activeInteractionButtonID = null;
      }
      state.activeInteractionLayerID = action.payload;
    },
    setActiveInteractionButtonID(state, action: PayloadAction<string | null>) {
      state.activeInteractionButtonID = action.payload;
    },
    /** remember which base map a category shows; does not activate it */
    setSelectedByCategory(
      state,
      action: PayloadAction<{ categoryId: string; layer: BackgroundLayer }>
    ) {
      state.selectedByCategory[action.payload.categoryId] =
        action.payload.layer;
    },
    /** the models' opacity of the active category */
    changeBackground3dOpacity(state, action: PayloadAction<number>) {
      state.background3dOpacityByCategory[state.backgroundLayer.id] =
        action.payload;
    },
    changeBackground3dMainOpacity(state, action: PayloadAction<number>) {
      state.background3dMainOpacity = action.payload;
    },
    setSelected3dByCategory(
      state,
      action: PayloadAction<{ categoryId: string; index: number }>
    ) {
      state.selected3dByCategory[action.payload.categoryId] =
        action.payload.index;
    },
    setBackgroundLayer(state, action: PayloadAction<BackgroundLayer>) {
      state.backgroundLayer = action.payload;
    },

    setShowLeftScrollButton(state, action) {
      state.showLeftScrollButton = action.payload;
    },
    setShowRightScrollButton(state, action) {
      state.showRightScrollButton = action.payload;
    },
    setShowFullscreenButton(state, action: PayloadAction<boolean>) {
      state.showFullscreenButton = action.payload;
    },
    setShowHamburgerMenu(state, action: PayloadAction<boolean>) {
      state.showHamburgerMenu = action.payload;
    },
    setShowLocatorButton(state, action: PayloadAction<boolean>) {
      state.showLocatorButton = action.payload;
    },
    setShowMeasurementButton(state, action: PayloadAction<boolean>) {
      state.showMeasurementButton = action.payload;
    },

    setFocusMode(state, action: PayloadAction<boolean>) {
      state.focusMode = action.payload;
    },

    setStartDrawing(state, action: PayloadAction<boolean>) {
      state.startDrawing = action.payload;
    },
    setClickFromInfoView(state, action: PayloadAction<boolean>) {
      state.clickFromInfoView = action.payload;
    },
    setMaplibreMaps(state, action: PayloadAction<MapLibreMapEntry>) {
      const entry = action.payload;
      const current = state.maplibreMaps;
      const idx = current.findIndex((e) => e.id === entry.id);
      if (idx === -1) {
        state.maplibreMaps = [...current, entry];
      } else {
        const next = [...current];
        next[idx] = entry;
        state.maplibreMaps = next;
      }
    },
    setConfigSelection(state, action: PayloadAction<SelectionItem>) {
      state.configSelection = action.payload;
    },
    setLayersIdle(state, action: PayloadAction<boolean>) {
      state.layersIdle = action.payload;
    },
  },
});

export const {
  setLayers,
  appendLayer,
  updateLayer,
  updateStackEntry,
  createWorkflowGroup,
  removeLayer,
  removeLastLayer,
  setPermanentLayerHidden,

  appendSavedLayerConfig,
  deleteSavedLayerConfig,
  changePaleOpacity,
  changeBackgroundOpacity,
  changeOpacity,
  changeColoursBuildings,
  changeBackgroundVisibility,
  changeVisibility,

  setSelectedLayerIndex,
  setSelectedLayerIndexBackgroundLayer,
  setSelectedLayerIndexNoSelection,
  setNextSelectedLayerIndex,
  setPreviousSelectedLayerIndex,
  setActiveInteractionLayerID,
  setActiveInteractionButtonID,
  setSelectedByCategory,
  setSelected3dByCategory,
  changeBackground3dOpacity,
  changeBackground3dMainOpacity,
  setBackgroundLayer,
  setShowLeftScrollButton,
  setShowRightScrollButton,
  setShowFullscreenButton,
  setShowLocatorButton,
  setShowMeasurementButton,
  setShowHamburgerMenu,

  setFocusMode,
  setClickFromInfoView,
  setStartDrawing,

  toggleUseInFeatureInfo,
  setLayerFilterInfo,
  setLayerFilterState,
  setLayerDynamicStylingSelection,
  updateLayerFromLayerInfo,
  setMaplibreMaps,
  setConfigSelection,
  setLayersIdle,
} = slice.actions;

export const getBackgroundLayer = (state: RootState) =>
  state.mapping.backgroundLayer;

export const getHiddenPermanentLayers = (state: RootState): string[] =>
  state.mapping.hiddenPermanentLayers;

/** whether the visitor has hidden this permanent row */
export const getPermanentLayerHidden = (
  state: RootState,
  id: string
): boolean => state.mapping.hiddenPermanentLayers.includes(id);
export const getClickFromInfoView = (state: RootState) =>
  state.mapping.clickFromInfoView;
export const getFocusMode = (state: RootState) => state.mapping.focusMode;
export const getPaleOpacityValue = (state: RootState) =>
  state.mapping.paleOpacityValue;

export const getLayerStack = (state: RootState): LayerStackEntry[] =>
  state.mapping.layers;

/**
 * The layers the map actually draws, with groups flattened into their members.
 * This is what renderers, feature info, print and share consume, so grouping
 * stays invisible to them.
 *
 * Pinning is applied here as well, not only in the reducers: a stack rehydrated
 * from storage was ordered by whatever was stored, and a layer pinned by its
 * "alwaysOnTop" tool has to end up on top there too.
 */
export const getLayers = createSelector([getLayerStack], (stack) =>
  flattenLayerStack(applyPinning(stack))
);
export const getSavedLayerConfigs = (state: RootState) =>
  state.mapping.savedLayerConfigs;
export const getSelectedLayerIndex = (state: RootState) =>
  state.mapping.selectedLayerIndex;

// derived selectors for selectedLayerIndex;
export const getSelectedLayerIndexIsNoSelection = (state: RootState): boolean =>
  state.mapping.selectedLayerIndex === SELECTED_LAYER_INDEX.NO_SELECTION;
export const getSelectedLayerIndexIsBackground = (state: RootState): boolean =>
  state.mapping.selectedLayerIndex === SELECTED_LAYER_INDEX.BACKGROUND_LAYER;
export const getSelectedLayerIndexIsAddedLayer = (state: RootState): boolean =>
  state.mapping.selectedLayerIndex > SELECTED_LAYER_INDEX.NO_SELECTION;

export const getSelectedByCategory = (state: RootState) =>
  state.mapping.selectedByCategory;
export const getSelected3dByCategory = (state: RootState) =>
  state.mapping.selected3dByCategory;
export const getBackground3dOpacityByCategory = (state: RootState) =>
  state.mapping.background3dOpacityByCategory;
export const getBackground3dMainOpacity = (state: RootState) =>
  state.mapping.background3dMainOpacity;
/** the base map behind the active background category, with its own id */
export const getSelectedBackgroundEntry = createSelector(
  [getSelectedByCategory, getBackgroundLayer],
  (selectedByCategory, backgroundLayer): BackgroundLayer | undefined =>
    selectedByCategory[backgroundLayer.id]
);
export const getShowFullscreenButton = (state: RootState) =>
  state.mapping.showFullscreenButton;
export const getShowHamburgerMenu = (state: RootState) =>
  state.mapping.showHamburgerMenu;
export const getShowLeftScrollButton = (state: RootState) =>
  state.mapping.showLeftScrollButton;
export const getShowLocatorButton = (state: RootState) =>
  state.mapping.showLocatorButton;
export const getShowMeasurementButton = (state: RootState) =>
  state.mapping.showMeasurementButton;
export const getShowRightScrollButton = (state: RootState) =>
  state.mapping.showRightScrollButton;
export const getActiveInteractionLayerID = (state: RootState) =>
  state.mapping.activeInteractionLayerID;
export const getActiveInteractionButtonID = (state: RootState) =>
  state.mapping.activeInteractionButtonID;
export const getStartDrawing = (state: RootState) => state.mapping.startDrawing;
export const getMaplibreMaps = (state: RootState) => state.mapping.maplibreMaps;
export const getConfigSelection = (state: RootState) =>
  state.mapping.configSelection;
export const getLayersIdle = (state: RootState) => state.mapping.layersIdle;

export const getSelectedStackEntry = createSelector(
  [getLayerStack, getSelectedLayerIndex],
  (stack, index): LayerStackEntry | undefined =>
    index >= 0 ? stack[index] : undefined
);

export const getSelectedLayer = createSelector(
  [getSelectedStackEntry],
  (entry): Layer | undefined =>
    entry && !isLayerGroup(entry) ? entry : undefined
);

export const getSelectionShowsNoInfoView = createSelector(
  [getSelectedLayerIndex, getSelectedStackEntry],
  (index, entry): boolean =>
    index === SELECTED_LAYER_INDEX.NO_SELECTION ||
    (!!entry && !entryHasInfoView(entry))
);

export const getLayerState = createSelector(
  [
    getLayerStack,
    getBackgroundLayer,
    getSelectedByCategory,
    getSelectedLayerIndex,
  ],
  (layers, backgroundLayer, selectedByCategory, selectedLayerIndex) => ({
    // this state is what gets shared, and a share config is a stored stack:
    // no live React elements, no rows the app rebuilds on its own
    layers: dropUnrestorableRows(stripInteractionButtons(layers)),
    backgroundLayer,
    selectedByCategory,
    selectedLayerIndex,
  })
);

export default slice.reducer;
