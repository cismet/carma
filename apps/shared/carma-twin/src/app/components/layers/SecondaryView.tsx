/* eslint-disable jsx-a11y/no-static-element-interactions */
import {
  faChevronDown,
  faChevronLeft,
  faChevronRight,
  faChevronUp,
  faFilter,
  faLayerGroup,
  faShareNodes,
  faStar,
} from "@fortawesome/free-solid-svg-icons";
import { faStar as regularFaStar } from "@fortawesome/free-regular-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Badge } from "antd";
import { forwardRef, useContext, useEffect, useRef } from "react";
import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";
import { useDispatch, useSelector } from "react-redux";
import {
  SELECTED_LAYER_INDEX,
  useShareUrl,
} from "@carma-appframeworks/portals";
import { cn } from "@carma-commons/utils";
import {
  resolveSecondaryViewTargetAddon,
  resolveWorkflowGroup,
  SHADOW_TOOLS_INTERACTION_ID,
  ShadowIntensityHeaderControls,
  TargetAddonHost,
  useAddonState,
} from "@carma-mapping/addons";
import { iconMap } from "@carma-mapping/components";
import { buildLayerFavoriteItem } from "./layer-favorite-utils";

import {
  changeBackgroundVisibility,
  changeColoursBuildings,
  changeVisibility,
  getActiveInteractionLayerID,
  getBackgroundLayer,
  getLayerStack,
  getSelectedLayerIndex,
  getSelectedStackEntry,
  setActiveInteractionLayerID,
  setClickFromInfoView,
  setNextSelectedLayerIndex,
  setPreviousSelectedLayerIndex,
  setSelectedLayerIndex,
  setSelectedLayerIndexNoSelection,
} from "../../store/slices/mapping";
import {
  getUIShowInfo,
  getUIShowInfoText,
  setUIShowInfo,
  setUIShowInfoText,
} from "../../store/slices/ui";
import {
  entryHasInfoView,
  isLayerGroup,
  useLayerCatalog,
} from "@carma-mapping/layers";
import type {
  BackgroundLayer,
  Item,
  Layer,
  LayerGroup,
  LayerStackEntry,
} from "@carma-mapping/layers";
import { backgroundConfig } from "../../config/backgroundConfig";
import { IS_MEASUREMENT3D_AVAILABLE } from "../../config/measurement3d-availability";
import { is3dAnnotationAdhocLayer } from "../../helper/adhoc-feature-utils";
import BackgroundCategorySelection from "./BackgroundCategorySelection";
import BaseLayerInfo from "./BaseLayerInfo";
import LayerInfo from "./LayerInfo";
import OpacitySlider from "./OpacitySlider";
import { useBuildingColour } from "../../hooks/useBuildingColour";
import { useIs3dView } from "../../hooks/useIs3dView";
import { layerOpacityInView } from "../../helper/raster-3d-opacity";
import { useBackground3dOpacity } from "../../hooks/libre/useBackground3dOpacity";
import VisibilityToggle from "./VisibilityToggle";
import BuildingColourToggle from "./BuildingColourToggle";
import { getDynamicStylingFilterDisabledHint } from "@carma-mapping/components";
import DynamicStylingLayerIcon from "./DynamicStylingLayerIcon";
import { hasLayerFilterControl } from "./LayerFilterControl";
import { InteractionContent } from "./InteractionView";
import { DEFAULT_LAYER_VISIBILITY_TOGGLE_LABELS } from "./layer-visibility-toggle-props";
import {
  SHADOW_SIMULATION_LAYER_ID,
  SHADOW_TEXTURE_LAYER_ID,
} from "../../hooks/useShadowSimulationLayerButton";
import { MODEL_COLLECTION_LAYER_ID } from "../../hooks/useModelCollectionLayerButton";
import {
  collectShareEntries,
  isShareableEntry,
} from "../../helper/share-entries";

type Ref = HTMLDivElement;

interface SecondaryViewProps {}

const SecondaryView = forwardRef<Ref, SecondaryViewProps>(({}, _ref) => {
  void _ref;
  const { routedMapRef } = useContext<typeof TopicMapContext>(TopicMapContext);
  const infoRef = useRef<HTMLDivElement>(null);
  const dispatch = useDispatch();
  const showInfo = useSelector(getUIShowInfo);
  const showInfoText = useSelector(getUIShowInfoText);
  const selectedLayerIndex = useSelector(getSelectedLayerIndex);
  const layerStack = useSelector(getLayerStack);
  const selectedEntry = useSelector(getSelectedStackEntry);
  const backgroundLayer = useSelector(getBackgroundLayer);
  const { favorites, addFavorite, removeFavorite } = useLayerCatalog();
  const [shadowState, setShadowState] = useAddonState("shadowSimulation");
  const [modelState, setModelState] = useAddonState("modelCollection");
  const activeInteractionLayerID = useSelector(getActiveInteractionLayerID);
  const entry =
    (selectedLayerIndex >= 0 ? selectedEntry : backgroundLayer) ??
    backgroundLayer;
  const group = isLayerGroup(entry as LayerStackEntry)
    ? (entry as LayerGroup)
    : undefined;
  // layer-only data (props, conf, favorites, filters) must not be read for a
  // group entry
  const layer = group ? undefined : (entry as Layer | BackgroundLayer);
  // a workflow layer: a group carrying an addon's definition (see the addons
  // library's `lib/workflow.ts`); it shows its addon's icon and name
  const workflowGroup = group ? resolveWorkflowGroup(group) : undefined;
  const groupIcon =
    group?.icon && group.icon in iconMap
      ? iconMap[group.icon as keyof typeof iconMap]
      : faLayerGroup;

  const resolveLayerLegend = (target: Layer | BackgroundLayer) => {
    const vectorLegend =
      target?.conf?.vectorLegend ||
      (target?.layerInfo?.vectorLegend as string) ||
      target?.other?.vectorLegend;
    return vectorLegend && target.layerType === "vector"
      ? [{ OnlineResource: vectorLegend }]
      : // an addon row has no `props`, so its legend travels in `layerInfo`
        target.props?.legend || target.layerInfo?.legend || [];
  };
  // a group shows its configured legend images, otherwise its members' legends
  const legend = group
    ? group.groupInfo?.legend?.map((url) => ({ OnlineResource: url })) ??
      group.layers.flatMap(resolveLayerLegend)
    : resolveLayerLegend(layer);

  const icon = entry.title.includes("Orthofoto")
    ? "ortho"
    : entry.title === "Bäume"
    ? "bäume"
    : entry.title.includes("gärten")
    ? "gärten"
    : undefined;
  const isBaseLayer = selectedLayerIndex === -1;
  const is3dView = useIs3dView();
  const background3d = useBackground3dOpacity();
  const models3d = isBaseLayer ? background3d : undefined;
  // in 3D the one slider drives a covering mesh, or else scales base map and
  // models together (their own sliders are in the layer list)
  const slider3d = !models3d
    ? undefined
    : models3d.coversBase
    ? "models"
    : "main";
  const mainOpacity = models3d
    ? models3d.coversBase
      ? models3d.opacity
      : models3d.main
    : isBaseLayer
    ? entry.opacity ?? 1
    : layerOpacityInView(
        entry as LayerStackEntry,
        is3dView && !background3d?.coversBase
      );
  const coloursBuildings = useBuildingColour(entry, isBaseLayer);
  const secondaryViewAddon =
    !isBaseLayer && !group
      ? resolveSecondaryViewTargetAddon(layer as Layer)
      : undefined;
  const isShadowSimulationLayer =
    entry.id === SHADOW_SIMULATION_LAYER_ID &&
    secondaryViewAddon?.kind === "shadowSimulation";
  // the shadow row, or a style that launches the shadows (`getLayerLaunchedAddons`)
  const isShadowTextureLayer = secondaryViewAddon?.kind === "shadowTexture";
  const isShadowLayer = isShadowSimulationLayer || isShadowTextureLayer;
  // the rows switch the shadows with their eye; a launching style's eye hides
  // the style, and its slot, which is what hides the shadows then
  const isShadowRow =
    isShadowSimulationLayer || entry.id === SHADOW_TEXTURE_LAYER_ID;
  // The shadow rows open their sun controls from the chip's readout, in the
  // attached panel (`ShadowInteractionPanel`), so their info view is laid out
  // like any layer's: a slot in place of Transparenz and the info text below.
  const infoViewAddon = isShadowLayer ? undefined : secondaryViewAddon;
  // Intensität is the shadows' counterpart of Transparenz. The texture row has
  // no slot, neither knob changes it; a launching style keeps its Transparenz.
  const opacitySlot: "opacity" | "shadowIntensity" | "none" = infoViewAddon
    ? "none"
    : isShadowSimulationLayer
    ? "shadowIntensity"
    : entry.id === SHADOW_TEXTURE_LAYER_ID
    ? "none"
    : "opacity";

  // An addon row draws through its addon, not through the layer stack, so the
  // eye here would toggle a flag nothing reads. Its opacity does travel back
  // to the addon (see the bridge in useTimeSliderLayerButton), so the
  // Transparenz slider stays live.
  //
  // TODO: make the eye work for the time series. It needs a `visible` of its
  // own in the addon channel which the map layers multiply into their opacity;
  // the snap and blend layers' existing `setVisible` cannot be reused, it is
  // what the blend-to-tiles handover switches between. Then the bridge carries
  // `visible` alongside `opacity`, this guard goes, and the same disabled
  // toggle in LayerRow (gated on `skipSelection`) goes with it.
  const ownsOwnVisibility = !group && !!(layer as Layer).skipSelection;

  const isInteractionActive = activeInteractionLayerID === entry.id;
  const canFilter =
    !isBaseLayer && !group && hasLayerFilterControl(layer as Layer);
  const filterInfo = (layer as Layer)?.filterInfo;
  const filterDisabledHint = canFilter
    ? getDynamicStylingFilterDisabledHint(
        (layer as Layer).dynamicStyling,
        (layer as Layer).dynamicStylingSelection
      )
    : null;

  const canFavorite =
    !isBaseLayer &&
    !infoViewAddon &&
    !isShadowRow &&
    (entry.type === "layer" ||
      entry.type === "object" ||
      workflowGroup !== undefined);
  const isFavorite =
    canFavorite &&
    favorites.some(
      (favorite) =>
        favorite.id === `fav_${entry.id}` || favorite.id === entry.id
    );

  /**
   * A workflow layer as a favorite is the catalog's workflow kind, with its
   * members and its definition on board: adding it back goes through the
   * workflow-card path (`applyWorkflowLayerGroup`), which builds the same
   * group again from `workflowLayerItems` and `tools`.
   */
  const buildGroupFavoriteItem = (target: LayerGroup): Item => {
    // the members' legends, as the catalog card reads them (`props.Style`)
    // and as the restored group shows them (`groupInfo.legend`)
    const legendEntries = target.layers.flatMap(resolveLayerLegend);
    return {
      type: "workflow",
      id: target.id,
      title: target.title,
      description: target.description ?? "",
      serviceName: "workflow",
      icon: target.icon,
      tools: target.tools,
      workflowLayers: target.layers.map((member) => member.id),
      workflowLayerItems: target.layers.map(buildLayerFavoriteItem),
      ...(legendEntries.length > 0
        ? {
            props: { Style: [{ LegendURL: legendEntries }] },
            groupInfo: {
              ...target.groupInfo,
              legend: legendEntries.map((entry) => entry.OnlineResource),
            },
          }
        : {}),
    } as Item;
  };

  const buildFavoriteItem = (): Item => {
    if (group) {
      return buildGroupFavoriteItem(group);
    }
    const other = layer.other ?? {};
    const layerInfo = layer.layerInfo ?? {};
    return {
      title: layer.title,
      description: layer.description ?? "",
      id: layer.id,
      serviceName: other.serviceName ?? "custom",
      type: layer.type,
      tags: other.tags ?? layerInfo.tags,
      thumbnail: other.thumbnail ?? layerInfo.thumbnail,
      keywords: other.keywords ?? layerInfo.keywords,
      icon: other.icon ?? layer.icon,
      alternativeIcon: other.alternativeIcon,
      service: other.service,
      name: other.name,
      path: other.path,
      originalPath: other.originalPath,
      vectorLegend: other.vectorLegend ?? (layerInfo.vectorLegend as string),
      vectorStyle:
        (layerInfo.vectorStyle as string) ?? (layer.props?.style as string),
      props: {
        Style: layer.props?.legend
          ? [{ LegendURL: layer.props.legend }]
          : undefined,
        MetadataURL: layer.props?.metaData,
      },
    } as Item;
  };

  const toggleFavorite = () => {
    const item = buildFavoriteItem();
    if (isFavorite) {
      removeFavorite(item);
    } else {
      addFavorite(item);
    }
  };

  // A link that adds just this entry to the receiver's map: a layer, a group,
  // or a workflow row with its definition (and the layers it acts on).
  const { copyAdditiveShareUrl, contextHolder: shareContextHolder } =
    useShareUrl();
  const canShare = isShareableEntry(entry, isBaseLayer);

  useEffect(() => {
    const handleEscapeKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        dispatch(setSelectedLayerIndexNoSelection());
      }
    };

    document.addEventListener("keydown", handleEscapeKey);
    return () => {
      document.removeEventListener("keydown", handleEscapeKey);
    };
  }, [dispatch]);

  useEffect(() => {
    const findElementByIdRecursive = (element: Element, id: string) => {
      if (element.id === id) {
        return element;
      }

      for (let i = 0; i < element.children.length; i++) {
        const found = findElementByIdRecursive(element.children[i], id);
        if (found) {
          return found;
        }
      }

      return null;
    };

    const handleOutsideClick = (event: PointerEvent) => {
      // antd portals (dropdowns, date pickers) live on document.body but
      // belong to controls inside this view - clicking them must not close it.
      if (
        (event.target as Element)?.closest?.(
          ".ant-dropdown, .ant-picker-dropdown"
        )
      ) {
        return;
      }
      let newLayerIndex = -2;
      let removedOtherLayer = false;
      let returnFunction = false;
      let clickedInteractionButton = false;
      // the shadow row's date readout opens its settings beside the info view
      let clickedPanelBesideInfoView = false;
      const layerButtons = document.querySelectorAll('[id^="layer-"]');
      const removeLayerButtons = document.querySelectorAll(
        '[id^="removeLayerButton-"]'
      );
      const openBaseLayerViewButtons = document.querySelectorAll(
        '[id^="openBaseLayerView"]'
      );
      const interactionLayerButtons = document.querySelectorAll(
        '[id^="layerInteractionButton-"]'
      );

      openBaseLayerViewButtons.forEach((layerButton) => {
        if (layerButton.contains(event.target as Node)) {
          returnFunction = true;
          return;
        }
      });

      interactionLayerButtons.forEach((interactionButton) => {
        if (interactionButton.contains(event.target as Node)) {
          clickedInteractionButton = true;
          clickedPanelBesideInfoView = interactionButton.id.endsWith(
            `-${SHADOW_TOOLS_INTERACTION_ID}`
          );
        }
      });

      const foundElement = findElementByIdRecursive(
        event.target as Element,
        "openBaseLayerView"
      );

      if (foundElement) {
        returnFunction = true;
      }

      if (returnFunction) {
        return;
      }

      removeLayerButtons.forEach((layerButton) => {
        if (layerButton.contains(event.target as Node)) {
          removedOtherLayer = true;
        }
      });

      layerButtons.forEach((layerButton) => {
        if (layerButton.contains(event.target as Node)) {
          const entryId = layerButton.id.replace("layer-", "");
          const entryIndex = layerStack.findIndex(
            (entry) => entry.id === entryId
          );
          const clickedEntry = layerStack[entryIndex];
          if (!clickedEntry) {
            newLayerIndex = SELECTED_LAYER_INDEX.BACKGROUND_LAYER;
            return;
          }
          if (!entryHasInfoView(clickedEntry)) {
            // leave the selection cleared
            return;
          }
          newLayerIndex = entryIndex;
        }
      });

      if (clickedPanelBesideInfoView && newLayerIndex === selectedLayerIndex) {
        return;
      }

      if (removedOtherLayer) {
        if (newLayerIndex === selectedLayerIndex) {
          dispatch(setSelectedLayerIndexNoSelection());
        }
        return;
      }
      if (infoRef.current && !infoRef.current.contains(event.target as Node)) {
        const currentLayerIndex = selectedLayerIndex;
        console.debug(
          "handleOutsideClick newLayerIndex",
          newLayerIndex,
          currentLayerIndex
        );
        newLayerIndex === currentLayerIndex
          ? dispatch(setSelectedLayerIndexNoSelection())
          : dispatch(setSelectedLayerIndex(newLayerIndex));
        if (
          newLayerIndex !== SELECTED_LAYER_INDEX.NO_SELECTION &&
          !clickedInteractionButton
        ) {
          dispatch(setClickFromInfoView(true));
        }
      }
    };

    document.addEventListener("pointerdown", handleOutsideClick);
    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
    };
  }, [dispatch, selectedLayerIndex, layerStack]);

  useEffect(() => {
    return () => {
      routedMapRef?.leafletMap?.leafletElement.dragging.enable();
      routedMapRef?.leafletMap?.leafletElement.scrollWheelZoom.enable();
    };
  }, [routedMapRef]);

  // Both flags are stored. An addon's info view used to switch the text off
  // while expanding, and the next layer then opened expanded but empty; a
  // stored pair out of step is put back in step when the view opens.
  const infoFlagsChecked = useRef(false);
  useEffect(() => {
    if (infoFlagsChecked.current) return;
    infoFlagsChecked.current = true;
    if (showInfo !== showInfoText) {
      dispatch(setUIShowInfoText(showInfo));
    }
  }, [dispatch, showInfo, showInfoText]);

  const iconId = `secview-icon-${entry.id}`;
  const toggleInfo = () => {
    const nextShowInfo = !showInfo;
    dispatch(setUIShowInfo(nextShowInfo));
    // the text follows the flag, late while the view grows
    if (infoViewAddon || !nextShowInfo) {
      dispatch(setUIShowInfoText(nextShowInfo));
      return;
    }
    setTimeout(() => dispatch(setUIShowInfoText(true)), isBaseLayer ? 0 : 80);
  };

  return (
    <div className="pt-3 w-full pointer-events-none">
      {shareContextHolder}
      <div className="flex items-center justify-center w-full">
        <div
          ref={infoRef}
          className={cn(
            "pointer-events-auto",
            "min-w-[280px] sm:max-w-[560px] md:max-w-[720px] lg:w-full w-[100vw] sm:w-3/4 sm:mx-0 shrink-0",
            "h-fit bg-white button-shadow rounded-[10px] flex flex-col relative secondary-view gap-2 py-2 transition-all duration-300",
            showInfo
              ? infoViewAddon
                ? "max-h-[min(600px,80vh)]"
                : "sm:max-h-[600px] sm:h-[70vh] h-[80vh]"
              : isBaseLayer
              ? "h-fit"
              : "h-fit sm:h-12"
          )}
          onMouseEnter={() => {
            routedMapRef?.leafletMap?.leafletElement.dragging.disable();
            routedMapRef?.leafletMap?.leafletElement.scrollWheelZoom.disable();
          }}
          onMouseLeave={() => {
            routedMapRef?.leafletMap?.leafletElement.dragging.enable();
            routedMapRef?.leafletMap?.leafletElement.scrollWheelZoom.enable();
          }}
        >
          <button
            className="text-base rounded-full flex items-center justify-center p-2 hover:text-neutral-600 absolute top-2 left-1"
            onClick={() => dispatch(setPreviousSelectedLayerIndex())}
          >
            <FontAwesomeIcon icon={faChevronLeft} />
          </button>
          <button
            className="text-base rounded-full flex items-center justify-center p-2 hover:text-neutral-600 absolute top-2 right-1"
            onClick={() => dispatch(setNextSelectedLayerIndex())}
          >
            <FontAwesomeIcon icon={faChevronRight} />
          </button>
          <div
            className={cn(
              "flex items-center w-full shrink-0 gap-2 px-6 sm:px-0 h-8",
              infoViewAddon ? "sm:gap-3" : "sm:gap-6"
            )}
          >
            <div
              className={cn(
                "min-w-0 flex items-center gap-2 flex-1 sm:flex-none",
                infoViewAddon ? "sm:w-auto sm:shrink-0" : "sm:w-1/4"
              )}
            >
              {group ? (
                <FontAwesomeIcon
                  icon={groupIcon}
                  className="text-gray-700"
                  id={iconId}
                />
              ) : (
                <DynamicStylingLayerIcon
                  layer={layer}
                  fallbackIcon={
                    isShadowTextureLayer
                      ? "shadow-simulation"
                      : layer.icon ?? icon
                  }
                  isBackgroundLayer={isBaseLayer}
                  isBaseLayer={isBaseLayer}
                  iconId={iconId}
                />
              )}
              <label
                className="mb-0 text-base w-full truncate"
                htmlFor={iconId}
              >
                {isBaseLayer ? "Hintergrund" : entry.title}
              </label>
            </div>
            {opacitySlot === "shadowIntensity" && (
              <div className="hidden sm:flex w-full items-center">
                <ShadowIntensityHeaderControls />
              </div>
            )}
            {opacitySlot === "opacity" && (
              <div className="hidden sm:flex w-full items-center gap-2">
                <label
                  className="mb-0 text-[15px] whitespace-nowrap"
                  htmlFor="opacity-slider"
                >
                  Transparenz:
                </label>
                <div className="w-2/3 pt-1">
                  <OpacitySlider
                    isBackgroundLayer={isBaseLayer}
                    background3d={slider3d}
                    opacity={mainOpacity}
                    id={entry.id}
                    isVisible={entry.visible}
                    disabled={
                      IS_MEASUREMENT3D_AVAILABLE &&
                      is3dAnnotationAdhocLayer(entry)
                    }
                  />
                </div>
              </div>
            )}
            {canFilter && (
              <button
                className={cn(
                  "flex items-center justify-center sm:hidden",
                  filterDisabledHint
                    ? "cursor-not-allowed"
                    : "hover:text-gray-500 text-gray-600"
                )}
                aria-disabled={filterDisabledHint ? true : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  if (filterDisabledHint) {
                    return;
                  }
                  dispatch(
                    setActiveInteractionLayerID(
                      isInteractionActive ? null : entry.id
                    )
                  );
                }}
                title={
                  filterDisabledHint ??
                  (isInteractionActive
                    ? "Filter ausblenden"
                    : "Filter anzeigen")
                }
              >
                <Badge
                  count={
                    !filterDisabledHint &&
                    filterInfo &&
                    !filterInfo.isShowingAll
                      ? filterInfo.activeCount
                      : 0
                  }
                  size="small"
                  color="#4b5563"
                >
                  <FontAwesomeIcon
                    icon={faFilter}
                    className={
                      filterDisabledHint
                        ? "!text-gray-300"
                        : isInteractionActive
                        ? "!text-[#1677ff]"
                        : ""
                    }
                  />
                </Badge>
              </button>
            )}
            {canShare && (
              <button
                className="hover:text-gray-500 text-gray-600 flex items-center justify-center"
                onClick={(e) => {
                  e.stopPropagation();
                  void copyAdditiveShareUrl({
                    entries: collectShareEntries(entry as LayerStackEntry),
                  });
                }}
                title="Link zu diesem Karteninhalt kopieren"
                data-test-id="share-layer-secondary-view"
              >
                <FontAwesomeIcon icon={faShareNodes} />
              </button>
            )}
            {canFavorite && (
              <button
                className="hover:text-gray-500 text-gray-600 flex items-center justify-center"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavorite();
                }}
                title={isFavorite ? "Favorit entfernen" : "Favorisieren"}
                data-test-id={
                  isFavorite
                    ? "remove-layer-favorite-secondary-view"
                    : "add-layer-favorite-secondary-view"
                }
              >
                <FontAwesomeIcon
                  icon={isFavorite ? faStar : regularFaStar}
                  className={isFavorite ? "text-yellow-400" : ""}
                />
              </button>
            )}
            {coloursBuildings !== undefined && (
              <BuildingColourToggle
                coloured={coloursBuildings}
                onToggle={(next) =>
                  dispatch(
                    changeColoursBuildings({
                      id: entry.id,
                      coloursBuildings: next,
                    })
                  )
                }
              />
            )}
            <VisibilityToggle
              visible={entry.visible}
              disabled={ownsOwnVisibility}
              labels={DEFAULT_LAYER_VISIBILITY_TOGGLE_LABELS}
              onToggleVisibility={(nextVisible) => {
                // The row's visibility goes first: a shadow row still visible
                // when the shadows go off counts as switched off on the map
                // and is removed (useShadowSimulationLayerButton).
                dispatch(
                  isBaseLayer
                    ? changeBackgroundVisibility(nextVisible)
                    : changeVisibility({ id: entry.id, visible: nextVisible })
                );
                if (isShadowRow && shadowState) {
                  setShadowState({ ...shadowState, enabled: nextVisible });
                }
                if (entry.id === MODEL_COLLECTION_LAYER_ID && modelState) {
                  setModelState({ ...modelState, visible: nextVisible });
                }
              }}
            />
            <button
              type="button"
              aria-label={
                showInfo ? "Details einklappen" : "Details ausklappen"
              }
              aria-expanded={showInfo}
              onClick={toggleInfo}
              className="relative fa-stack"
            >
              {showInfo ? (
                <FontAwesomeIcon
                  className="text-base pr-[5px]"
                  icon={faChevronUp}
                />
              ) : (
                <FontAwesomeIcon
                  className="text-base pr-[5px]"
                  icon={faChevronDown}
                />
              )}
            </button>
          </div>

          {opacitySlot === "shadowIntensity" && (
            <div className="flex sm:hidden items-center w-full px-6 shrink-0">
              <ShadowIntensityHeaderControls />
            </div>
          )}
          {opacitySlot === "opacity" && (
            <div className="flex sm:hidden items-center w-full gap-2 px-6 shrink-0">
              <label
                className="mb-0 text-[15px] whitespace-nowrap"
                htmlFor="opacity-slider"
              >
                Transparenz:
              </label>
              <div className="flex-1 pt-1">
                <OpacitySlider
                  isBackgroundLayer={isBaseLayer}
                  background3d={slider3d}
                  opacity={mainOpacity}
                  id={entry.id}
                  isVisible={entry.visible}
                />
              </div>
              <span className="text-sm w-10 text-right whitespace-nowrap">
                {Math.round((1 - mainOpacity) * 100)}%
              </span>
            </div>
          )}

          {isInteractionActive && !group && (
            <div className="w-full px-6 pb-1 sm:hidden">
              <InteractionContent layer={layer as Layer} />
            </div>
          )}

          {showInfo && infoViewAddon && !group && (
            <div className="w-full px-6 pb-2 overflow-y-auto">
              <TargetAddonHost addon={infoViewAddon} target={layer as Layer} />
            </div>
          )}

          {isBaseLayer && (
            <div className="flex flex-col gap-2 pb-4">
              <div className="w-full flex last:rounded-s-md first:rounded-s-md">
                {backgroundConfig.categories.map((category) => (
                  <BackgroundCategorySelection
                    key={category.id}
                    category={category}
                  />
                ))}
              </div>
            </div>
          )}

          {showInfoText && !infoViewAddon && (
            <hr className="h-px my-0 bg-gray-300 border-0 w-full sm:hidden" />
          )}
          {showInfoText &&
            !infoViewAddon &&
            (isBaseLayer ? (
              <BaseLayerInfo />
            ) : group ? (
              <LayerInfo
                description={group.description ?? ""}
                legend={legend}
                metaDataText={group.groupInfo?.metaDataText}
                links={group.groupInfo?.links}
                footerText={`${workflowGroup?.spec.label ?? "Layer-Gruppe"} (${
                  group.layers.length
                } Layer)`}
              />
            ) : (
              <LayerInfo
                description={layer.description}
                legend={legend}
                links={layer.layerInfo?.links}
                // the shadow rows are no map service: the browser draws them
                footerText={isShadowRow ? "Im Browser berechnet" : undefined}
                zoomLevels={{
                  maxZoom: layer.props?.maxZoom,
                  minZoom: layer.props?.minZoom,
                }}
              />
            ))}
        </div>
      </div>
    </div>
  );
});

export default SecondaryView;
