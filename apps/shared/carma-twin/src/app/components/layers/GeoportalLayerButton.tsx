/* eslint-disable jsx-a11y/no-static-element-interactions */
/* eslint-disable jsx-a11y/click-events-have-key-events */
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { useInView } from "react-intersection-observer";
import { useDispatch, useSelector } from "react-redux";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import {
  faEye,
  faEyeSlash,
  faFilter,
  faThumbtack,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import L from "leaflet";

import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";

import type { BackgroundLayer, Layer } from "@carma-mapping/layers";
import { getInteractionButtons, isLayerGroup } from "@carma-mapping/layers";
import { isAlwaysOnTop } from "@carma-mapping/addons";
import { cn } from "@carma-commons/utils";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";

import {
  getSelectedFeature,
  setSelectedFeature as setSelectedFeatureAction,
} from "../../store/slices/features";
import {
  changeBackgroundVisibility,
  getClickFromInfoView,
  getLayerStack,
  getSelectedLayerIndex,
  getSelectionShowsNoInfoView,
  getActiveInteractionLayerID,
  getActiveInteractionButtonID,
  getShowLeftScrollButton,
  setClickFromInfoView,
  setSelectedLayerIndex,
  setSelectedLayerIndexNoSelection,
  setActiveInteractionLayerID,
  setActiveInteractionButtonID,
  setShowLeftScrollButton,
  setShowRightScrollButton,
  toggleUseInFeatureInfo,
  getMaplibreMaps,
  setLayerDynamicStylingSelection,
} from "../../store/slices/mapping";
import {
  UIMode,
  getUIMode,
  getUIShowLayerHideButtons,
  triggerFeatureInfoUpdateAction,
} from "../../store/slices/ui";
import {
  MEASUREMENT_DRAW_TOOLS_INTERACTION_ID,
  MEASUREMENT_LAYER_ID,
} from "../../hooks/useMeasurementLayerButton";
import "./pulsing.css";
import "./tabs.css";

import {
  LayerButton,
  DynamicStylingControl,
  getDynamicStylingOptionsConfigs,
  getDynamicStylingSelections,
  getDynamicStylingTitleSuffix,
  getDynamicStylingFilterDisabledHint,
  getDynamicStylingControlDisabledHint,
} from "@carma-mapping/components";
import DynamicStylingLayerIcon from "./DynamicStylingLayerIcon";
import { Badge, Spin, Tooltip } from "antd";
import { isMobile } from "react-device-detect";
import { LoadingOutlined } from "@ant-design/icons";
import { useLayerLoading, useLibreLayerLoading } from "@carma-mapping/utils";
import { useLibreContext } from "@carma-mapping/contexts";
import { useLibreMapEnabled } from "../../hooks/useLibreMapEnabled";
import { useGeoportalLayerButtonActions } from "../../hooks/use-geoportal-layer-button-actions";
import { useCurrentMapZoom } from "../../hooks/useCurrentMapZoom";
import {
  GEOPORTAL_LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES,
  getGeoportalLayerButtonBackgroundClassName,
  getGeoportalLayerToolActionButtonClassName,
} from "./layer-tool-action-button-style";
import { isLayerVisibleAtZoom } from "./layer-zoom-visibility";

export interface GeoportalLayerButtonProps {
  title: string;
  id: string;
  index: number;
  layer: Layer | BackgroundLayer;
  background?: boolean;
  hide?: boolean;
  actionSlot?: ReactNode;
  /** Shown in place of the layer icon, e.g. while the layer is incomplete. */
  iconSlot?: ReactNode;
  closeButton?: {
    icon?: IconDefinition;
    onClick?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  };
  closeButtonVariant?: "default" | "compact";
  interactionActivationMode?: "action" | "button";
  overflowVisible?: boolean;
}

/**
 * Tooltips on the row's buttons only where there is a mouse: on a touch
 * screen a tooltip opens on the tap itself and stays over the row and the
 * panel it just opened.
 */
const SHOW_TOOLTIPS = !isMobile;
const GeoportalLayerButton = ({
  title,
  id,
  index,
  layer,
  background,
  hide = false,
  actionSlot,
  iconSlot,
  closeButton,
  closeButtonVariant = "default",
  interactionActivationMode = "action",
  overflowVisible = false,
}: GeoportalLayerButtonProps) => {
  const { ref, inView } = useInView({
    threshold: 0.99,
    onChange: (inView) => {
      console.debug("HOOK: [LayerButton] inView", inView);
      if (hide) {
        return;
      }
      if (index === 0) {
        dispatch(setShowLeftScrollButton(!inView));
      } else if (index === layersLength - 1) {
        dispatch(setShowRightScrollButton(!inView));
      }
    },
  });
  const dispatch = useDispatch();
  const isLibreMap = useLibreMapEnabled();
  const { routedMapRef } = useContext<typeof TopicMapContext>(TopicMapContext);

  const { map: libreMap } = useLibreContext();
  const leafletLoading = useLayerLoading({
    map: routedMapRef?.leafletMap?.leafletElement as L.Map,
    layer,
  });
  const libreLoading = useLibreLayerLoading({ map: libreMap, layerId: id });
  const loading = leafletLoading.loading || libreLoading.loading;
  const error = leafletLoading.error || libreLoading.error;

  const selectedLayerIndex = useSelector(getSelectedLayerIndex);
  const showLayerHideButtons = useSelector(getUIShowLayerHideButtons);
  const showLeftScrollButton = useSelector(getShowLeftScrollButton);
  const clickFromInfoView = useSelector(getClickFromInfoView);
  const activeInteractionLayerID = useSelector(getActiveInteractionLayerID);
  const activeInteractionButtonID = useSelector(getActiveInteractionButtonID);
  const maplibreMaps = useSelector(getMaplibreMaps);
  const mode = useSelector(getUIMode);
  const showSettings = index === selectedLayerIndex;
  const layerStack = useSelector(getLayerStack);
  const layersLength = layerStack.length;
  /**
   * What the narrow layout counts: the layers the visitor put on the map. A
   * permanent row is the app's own and gets no button of its own either (see
   * `LayerWrapper`), so counting it would announce a layer that cannot be
   * reached from here. `layersLength` stays the whole stack, since the scroll
   * edges index into it.
   */
  const visitorLayerCount = layerStack.filter(
    (entry) => isLayerGroup(entry) || !entry.permanent
  ).length;
  const showsNoSelection = useSelector(getSelectionShowsNoInfoView);

  const isPinned = !!(layer as Layer).pinned;
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id,
      disabled: isPinned,
    });
  const buttonRef = useRef<HTMLDivElement>(null);

  const { closeIcon, handleLayerRemoveButtonClick } =
    useGeoportalLayerButtonActions({
      id,
      layer,
      showLayerHideButtons,
    });
  const resolvedCloseIcon = closeButton?.icon ?? closeIcon;
  const handleCloseButtonClick =
    closeButton?.onClick ?? handleLayerRemoveButtonClick;

  const mergedRef = useCallback(
    (el: HTMLDivElement | null) => {
      buttonRef.current = el;
      ref(el);
    },
    [ref]
  );
  const zoom = useCurrentMapZoom();
  const queryable =
    (layer?.queryable ||
      layer?.layerInfo?.accentColor ||
      layer?.layerInfo?.header) &&
    zoom < (layer.props.maxZoom ? layer.props.maxZoom : Infinity) &&
    zoom > (layer.props.minZoom ? layer.props.minZoom : 0);
  const map = routedMapRef?.leafletMap?.leafletElement as L.Map;
  const interactionButtons = getInteractionButtons(layer.interactionButtons);

  useEffect(() => {
    if (hide && activeInteractionLayerID === id) {
      dispatch(setActiveInteractionLayerID(null));
    }
  }, [hide, activeInteractionLayerID, id, dispatch]);

  useEffect(() => {
    if (!inView && selectedLayerIndex === index) {
      document.getElementById(`layer-${id}`)?.scrollIntoView();
    }
  }, [id, inView, index, selectedLayerIndex]);

  useEffect(() => {
    if (index === layersLength - 1 && inView) {
      dispatch(setShowRightScrollButton(false));
    }
  }, [layersLength]);

  const dynamicStylingConfigs = getDynamicStylingOptionsConfigs(
    layer.dynamicStyling
  );
  const dynamicStylingSelections = getDynamicStylingSelections(
    layer.dynamicStylingSelection
  );

  const titleSuffix = getDynamicStylingTitleSuffix(
    layer.dynamicStyling,
    layer.dynamicStylingSelection
  );

  const primaryListConfigIndex = dynamicStylingConfigs.findIndex(
    (c) => c.type === "list"
  );
  const filterDisabledHint = getDynamicStylingFilterDisabledHint(
    layer.dynamicStyling,
    layer.dynamicStylingSelection
  );
  // a filter bar left open closes once the styling switches the filter off
  const isFilterBarOpen =
    activeInteractionLayerID === id && !activeInteractionButtonID;
  useEffect(() => {
    if (filterDisabledHint && isFilterBarOpen) {
      dispatch(setActiveInteractionLayerID(null));
    }
  }, [filterDisabledHint, isFilterBarOpen, dispatch]);

  const isCurrentlyVisible = () => isLayerVisibleAtZoom(zoom, layer?.props);

  return (
    <div
      ref={mergedRef}
      className={cn(
        overflowVisible && "overflow-visible",
        // index === -1 && 'ml-auto',
        // index === layersLength - 1 && 'mr-auto',
        showLeftScrollButton && index === -1 && "pr-4",
        hide && "hidden"
      )}
      id={`layer-${id}`}
    >
      <LayerButton
        ref={setNodeRef}
        onClick={(e) => {
          e.stopPropagation();
          console.debug(
            "onClick LayerButton settings clickFromInfoView",
            showSettings,
            clickFromInfoView
          );
          if (activeInteractionLayerID && activeInteractionLayerID !== id) {
            dispatch(setActiveInteractionLayerID(null));
          }
          // The measurement layer has no dedicated interaction icon for its
          // draw-tools panel — clicking the row itself toggles the panel.
          // Only meaningful in the libreMap path; the leaflet path has its
          // own drawing UI driven by leaflet-draw.
          if (id === MEASUREMENT_LAYER_ID && isLibreMap) {
            const isPanelOpen =
              activeInteractionLayerID === id &&
              activeInteractionButtonID ===
                MEASUREMENT_DRAW_TOOLS_INTERACTION_ID;
            dispatch(setActiveInteractionLayerID(isPanelOpen ? null : id));
            dispatch(
              setActiveInteractionButtonID(
                isPanelOpen ? null : MEASUREMENT_DRAW_TOOLS_INTERACTION_ID
              )
            );
            return;
          }
          if (layer.rowClickInteractionId) {
            const panelId = layer.rowClickInteractionId;
            const isPanelOpen =
              activeInteractionLayerID === id &&
              activeInteractionButtonID === panelId;
            dispatch(setActiveInteractionLayerID(isPanelOpen ? null : id));
            dispatch(
              setActiveInteractionButtonID(isPanelOpen ? null : panelId)
            );
            return;
          }
          // A row that offers the info view falls through to the selection
          // below: its own panel is opened from one of its buttons, so the row
          // click is free to do what every other layer row does.
          if (interactionButtons.length > 0 && !layer.hasInfoView) {
            if (interactionActivationMode === "button") {
              const primaryInteractionButton = interactionButtons[0];
              const isActive =
                activeInteractionLayerID === id &&
                activeInteractionButtonID === primaryInteractionButton.id;
              dispatch(setActiveInteractionLayerID(isActive ? null : id));
              dispatch(
                setActiveInteractionButtonID(
                  isActive ? null : primaryInteractionButton.id
                )
              );
            }
            return;
          }
          if (layer.skipSelection && !layer.hasInfoView) {
            return;
          }
          if (!clickFromInfoView) {
            showSettings
              ? dispatch(setSelectedLayerIndexNoSelection())
              : dispatch(setSelectedLayerIndex(index));
          } else {
            dispatch(setClickFromInfoView(false));
          }
        }}
        // make sure the shadow is still visible after click
        onMouseDown={(e) => e.preventDefault()}
        style={{
          transform: CSS.Translate.toString(transform),
          userSelect: "none",
          touchAction: "none",
        }}
        {...(isPinned ? {} : listeners)}
        {...(isPinned ? {} : attributes)}
        classNames={[
          getGeoportalLayerButtonBackgroundClassName({
            showsNoSelection,
            visible: layer.visible,
            isSelected: showSettings,
          }),
          !isCurrentlyVisible() && "opacity-50",
          background ? "pr-3" : "pr-2",
          "pl-3",
        ]}
      >
        {background && showLayerHideButtons ? (
          <button
            type="button"
            id={`backgroundLayerVisibilityButton-${id}`}
            className="hover:text-gray-500 text-gray-600 flex items-center justify-center w-6"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dispatch(changeBackgroundVisibility(!layer.visible));
            }}
            aria-label={
              layer.visible
                ? "Hintergrundkarte ausblenden"
                : "Hintergrundkarte einblenden"
            }
          >
            <FontAwesomeIcon
              icon={layer.visible ? faEye : faEyeSlash}
              className="text-base leading-none"
            />
          </button>
        ) : (
          iconSlot ?? (
            <DynamicStylingLayerIcon
              layer={layer}
              id={id}
              fallbackIcon={layer.icon}
              isBackgroundLayer={background}
              iconClassName={loading && isCurrentlyVisible() ? "icon" : ""}
            />
          )
        )}

        {/* the narrow layout's summary belongs to the background button, the
            one row it always shows; a row kept through the map-only view
            (the navigation's) says what it is itself */}
        {background && visitorLayerCount > 0 && (
          <span className="text-base sm:hidden">{visitorLayerCount} Layer</span>
        )}
        {error && (
          <div
            className="absolute bottom-0.5 left-0 flex"
            style={{ width: buttonRef.current?.clientWidth + "px" }}
          >
            <div className="w-full mx-3 h-[1px] rounded-lg bg-red-500" />
          </div>
        )}

        {!background && (
          <>
            <span className="text-base ml-1">
              {titleSuffix ? `${title} ${titleSuffix}` : title}
            </span>
            {isAlwaysOnTop(layer) && (
              <Tooltip
                title={
                  SHOW_TOOLTIPS ? "Dieser Layer bleibt über den anderen" : null
                }
              >
                <FontAwesomeIcon
                  icon={faThumbtack}
                  className="text-xs !text-gray-600 px-1.5"
                />
              </Tooltip>
            )}
            {interactionActivationMode === "action" && layer.filterConfig && (
              // faded like a switched off toggle (e.g. the point cloud icon)
              // while the selected styling leaves the filter without effect
              <Tooltip title={filterDisabledHint}>
                <button
                  id={`layerInteractionButton-${id}`}
                  className={cn(
                    "group",
                    getGeoportalLayerToolActionButtonClassName(
                      activeInteractionLayerID === id
                    ),
                    filterDisabledHint && "!cursor-not-allowed"
                  )}
                  // aria-disabled instead of disabled: a disabled button gets
                  // no hover, so the tooltip saying why would never show
                  aria-disabled={filterDisabledHint ? true : undefined}
                  aria-label={filterDisabledHint ?? undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (filterDisabledHint) {
                      return;
                    }
                    dispatch(
                      setActiveInteractionLayerID(
                        activeInteractionLayerID === id ? null : id
                      )
                    );
                  }}
                >
                  <Badge
                    count={
                      !filterDisabledHint &&
                      layer.filterInfo &&
                      !layer.filterInfo.isShowingAll
                        ? layer.filterInfo.activeCount
                        : 0
                    }
                    size="small"
                    color="#4b5563"
                  >
                    <FontAwesomeIcon
                      icon={faFilter}
                      className={cn(
                        "text-sm",
                        filterDisabledHint
                          ? "!text-gray-300"
                          : activeInteractionLayerID === id
                          ? "!text-[#1677ff]"
                          : "!text-gray-600 group-hover:!text-gray-500"
                      )}
                    />
                  </Badge>
                </button>
              </Tooltip>
            )}

            {interactionActivationMode === "action" &&
              interactionButtons.map((btn) => {
                const isActive =
                  activeInteractionLayerID === id &&
                  activeInteractionButtonID === btn.id;
                const button = (
                  <button
                    key={btn.id}
                    id={`layerInteractionButton-${id}-${btn.id}`}
                    className={getGeoportalLayerToolActionButtonClassName(
                      isActive,
                      btn.switchedOn
                        ? GEOPORTAL_LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES.switchedOn
                        : undefined
                    )}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (btn.onClick) {
                        btn.onClick();
                        return;
                      }
                      dispatch(
                        setActiveInteractionLayerID(isActive ? null : id)
                      );
                      dispatch(
                        setActiveInteractionButtonID(isActive ? null : btn.id)
                      );
                    }}
                  >
                    {btn.icon}
                  </button>
                );
                return btn.tooltip && SHOW_TOOLTIPS ? (
                  <Tooltip key={btn.id} title={btn.tooltip}>
                    {button}
                  </Tooltip>
                ) : (
                  button
                );
              })}

            {dynamicStylingConfigs.map((config, idx) => {
              if (idx === primaryListConfigIndex) return null;
              return (
                <DynamicStylingControl
                  key={idx}
                  config={config}
                  carmaLayerId={id}
                  currentSelection={
                    dynamicStylingSelections[idx] || config.default
                  }
                  onSelectionChange={(selection) => {
                    dispatch(
                      setLayerDynamicStylingSelection({
                        id,
                        configIndex: idx,
                        selection,
                      })
                    );
                  }}
                  showIcon={false}
                  disabledHint={getDynamicStylingControlDisabledHint(
                    dynamicStylingConfigs,
                    layer.dynamicStylingSelection,
                    config
                  )}
                />
              );
            })}

            {actionSlot}

            <button
              id={`removeLayerButton-${id}`}
              className={cn(
                closeButtonVariant === "compact"
                  ? "h-8 w-8 min-w-8 flex items-center justify-center text-gray-600 hover:text-gray-500"
                  : "hover:text-gray-500 text-gray-600 px-1.5 flex items-center justify-center"
              )}
              onClick={handleCloseButtonClick}
            >
              <FontAwesomeIcon
                icon={resolvedCloseIcon}
                className={cn(
                  closeButtonVariant === "compact"
                    ? "text-base leading-none"
                    : "text-xs"
                )}
              />
            </button>
          </>
        )}
        {queryable && mode === UIMode.FEATURE_INFO && !background && (
          <div
            className="absolute flex items-center top-[32px] left-0 z-[999999999]"
            style={{ width: buttonRef.current?.clientWidth + "px" }}
          >
            <div
              onClick={(e) => {
                e.stopPropagation();
                dispatch(toggleUseInFeatureInfo({ id }));
              }}
              className={cn(
                "h-[5px] z-[999999999] cursor-pointer w-full mx-3 rounded-full",
                layer.useInFeatureInfo && "bg-[#1677ff]",
                !layer.useInFeatureInfo && "bg-gray-500"
              )}
            />
          </div>
        )}
      </LayerButton>
    </div>
  );
};

export default GeoportalLayerButton;
