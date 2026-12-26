import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faChevronUp,
  faPlane,
  faUpDownLeftRight,
} from "@fortawesome/free-solid-svg-icons";

import type { InteractionButton, Layer } from "@carma-mapping/layers";

import {
  activeSeriesOption,
  useObliqueViewerActions,
  type ObliqueSeriesOption,
} from "./oblique-actions";
import { ObliqueSeriesDropdown } from "./ObliqueSeriesDropdown";
import { strings } from "./strings.de";

export const OBLIQUE_LAYER_ID = "__obliqueViewer__";

/** the ribbon the row opens, registered by the host */
export const OBLIQUE_TOOLS_INTERACTION_ID = "oblique-viewer-tools";

/** the row's year dropdown, which opens its menu instead of the ribbon */
export const OBLIQUE_SERIES_ID = "oblique-viewer-series";

/**
 * The row's plane: flies to the image and shows the preview, or ends it.
 * It acts instead of opening anything and is blue while the preview is on.
 */
export const OBLIQUE_FLY_TOGGLE_ID = "oblique-viewer-fly-toggle";

/** blue while the ribbon is open, black while it is not */
export const OBLIQUE_ICON_COLOR = { open: "#1677ff", closed: "#000000" };

/** pulls the year and the tools button away from the title */
const SEPARATOR_STYLE: CSSProperties = {
  marginLeft: "6px",
  paddingLeft: "8px",
  borderLeft: "1px solid rgb(0 0 0 / 0.12)",
};

/**
 * The row the layer bar shows while the viewer is on: the title, the year,
 * the button that opens the tools, and the flight to the image. Same shape
 * as the flood's and the time series' rows, so a route's tools read as one
 * family.
 */
export const OBLIQUE_LAYER: Layer = {
  id: OBLIQUE_LAYER_ID,
  title: strings.title,
  type: "object",
  icon: "oblique",
  iconColor: OBLIQUE_ICON_COLOR.closed,
  visible: true,
  pinned: "last",
  skipSelection: true,
  rowClickInteractionId: OBLIQUE_TOOLS_INTERACTION_ID,
};

const buildInteractionButtons = ({
  panelOpen,
  previewVisible,
  hasImage,
  onFlyToggle,
  series,
}: {
  panelOpen: boolean;
  previewVisible: boolean;
  hasImage: boolean;
  onFlyToggle: () => void;
  series: {
    options: readonly ObliqueSeriesOption[];
    activeId: string | undefined;
    disabled: boolean;
    onSelect: (id: string) => void;
  };
}): InteractionButton[] => {
  const buttons: InteractionButton[] = [];
  if (series.options.length > 1) {
    buttons.push({
      id: OBLIQUE_SERIES_ID,
      icon: <ObliqueSeriesDropdown {...series} style={SEPARATOR_STYLE} />,
      // the dropdown takes the click; a click beside it does nothing
      onClick: () => undefined,
    });
  }
  buttons.push({
    // same id as `rowClickInteractionId`, so the button is lit while the
    // ribbon is open and clicking it closes the ribbon again; the arrows
    // say what the ribbon is for, the chevron that it folds out
    id: OBLIQUE_TOOLS_INTERACTION_ID,
    icon: (
      <span className="inline-flex items-center gap-1" style={SEPARATOR_STYLE}>
        <FontAwesomeIcon icon={faUpDownLeftRight} />
        <FontAwesomeIcon
          icon={panelOpen ? faChevronUp : faChevronDown}
          style={{ fontSize: "8px" }}
        />
      </span>
    ),
    tooltip: panelOpen ? strings.toolsCloseTooltip : strings.toolsOpenTooltip,
  });
  if (hasImage) {
    buttons.push({
      id: OBLIQUE_FLY_TOGGLE_ID,
      icon: <FontAwesomeIcon icon={faPlane} />,
      switchedOn: previewVisible,
      tooltip: previewVisible
        ? strings.closePreviewTooltip
        : strings.flyToImageTooltip,
      onClick: onFlyToggle,
    });
  }
  return buttons;
};

export type UseObliqueLayerRowOptions = {
  /** whether the host currently shows the row */
  hasRow: boolean;
  /**
   * Whether this route mounts the addon that runs the viewer. A row that
   * outlived its route has nothing behind it and is dropped.
   */
  hasEngine: boolean;
  /** whether the host is showing the ribbon */
  panelOpen: boolean;
  onAdd: (layer: Layer) => void;
  /**
   * Show the ribbon. Called when the viewer starts, or comes back after a
   * reload, and the ribbon was open when it last ran.
   */
  onOpenPanel: () => void;
  onRemove: (id: string) => void;
  /** the host keeps a snapshot, so a changed row has to be handed over again */
  onUpdate?: (layer: Layer) => void;
};

/**
 * Keeps the row and the viewer in step. The row belongs to the host: the
 * addon only says when it should appear and what it contains, so no store
 * reaches into this library.
 */
export const useObliqueLayerRow = ({
  hasRow,
  hasEngine,
  panelOpen,
  onAdd,
  onOpenPanel,
  onRemove,
  onUpdate,
}: UseObliqueLayerRowOptions) => {
  const {
    isOn,
    setOn,
    title,
    previewVisible,
    selectedImageId,
    seriesId,
    seriesOptions,
    isBusy,
    setSeries,
    setPanelOpen,
    ribbonOpen,
    publish,
    sendRequest,
  } = useObliqueViewerActions();
  const activeSeriesId = activeSeriesOption(seriesId, seriesOptions)?.id;

  // the app owns the panel state; the row's icon colour reads it from here
  useEffect(() => {
    setPanelOpen(panelOpen);
  }, [panelOpen, setPanelOpen]);

  const layer = useMemo(
    () => ({
      ...OBLIQUE_LAYER,
      title,
      iconColor: panelOpen
        ? OBLIQUE_ICON_COLOR.open
        : OBLIQUE_ICON_COLOR.closed,
      interactionButtons: buildInteractionButtons({
        panelOpen,
        previewVisible,
        hasImage: selectedImageId !== null,
        onFlyToggle: () => sendRequest({ type: "flyToImage" }),
        series: {
          options: seriesOptions,
          activeId: activeSeriesId,
          disabled: isBusy,
          onSelect: setSeries,
        },
      }),
    }),
    [
      title,
      previewVisible,
      selectedImageId,
      panelOpen,
      sendRequest,
      seriesOptions,
      activeSeriesId,
      isBusy,
      setSeries,
    ]
  );

  const layerRef = useRef(layer);
  layerRef.current = layer;

  const onAddRef = useRef(onAdd);
  onAddRef.current = onAdd;
  const onOpenPanelRef = useRef(onOpenPanel);
  onOpenPanelRef.current = onOpenPanel;

  // The ribbon opens with the viewer on its first start ever (nothing
  // stored yet) and afterwards only if it was open when the viewer last
  // ran. Its state is remembered while the viewer runs and its row is
  // there, so the closing of the viewer, which takes the ribbon with it,
  // does not count.
  const ribbonRestoredRef = useRef(false);
  useEffect(() => {
    if (!isOn) {
      ribbonRestoredRef.current = false;
      return;
    }
    if (!hasEngine || !hasRow) return;
    if (!ribbonRestoredRef.current) {
      ribbonRestoredRef.current = true;
      if (ribbonOpen && !panelOpen) onOpenPanelRef.current();
      return;
    }
    if (panelOpen !== ribbonOpen) publish({ ribbonOpen: panelOpen });
  }, [isOn, hasEngine, hasRow, panelOpen, ribbonOpen, publish]);
  const onRemoveRef = useRef(onRemove);
  onRemoveRef.current = onRemove;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  // the row carries the readout, so it goes stale on every move
  useEffect(() => {
    if (hasEngine && hasRow) {
      onUpdateRef.current?.(layer);
    }
  }, [hasEngine, hasRow, layer]);

  const prevRef = useRef({ isOn, hasRow });
  /** what we last asked the host for, so a re-render before the host's state
   *  catches up does not send the same request twice */
  const requestedRef = useRef<"add" | "remove" | null>(null);
  /** the warning is about the route's configuration, so once is enough */
  const warnedRef = useRef(false);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { isOn, hasRow };

    // No engine on this route: nothing can run the viewer, so the row goes
    // instead of offering a control with nothing behind it.
    if (!hasEngine) {
      if (hasRow) {
        if (!warnedRef.current) {
          warnedRef.current = true;
          console.warn(
            '[ADDON STATE] an oblique viewer row reached a route that mounts no "obliqueViewer" ' +
              "addon; dropping the row. A route that offers the viewer has to declare the addon."
          );
        }
        requestedRef.current = null;
        onRemoveRef.current(OBLIQUE_LAYER_ID);
      }
      return;
    }

    // removed via the row's ✕ while the viewer is still on
    if (isOn && !hasRow && prev.hasRow) {
      requestedRef.current = null;
      setOn(false);
      return;
    }

    if (isOn === hasRow) {
      requestedRef.current = null;
      return;
    }

    if (isOn && requestedRef.current !== "add") {
      requestedRef.current = "add";
      onAddRef.current(layerRef.current);
      return;
    }

    // The viewer restores itself from storage alongside the row, so a row
    // that came back from the host's persistence normally finds `isOn` true.
    // Only a row whose stored state says off ends up here, and that one is
    // stale.
    if (!isOn && requestedRef.current !== "remove") {
      requestedRef.current = "remove";
      onRemoveRef.current(OBLIQUE_LAYER_ID);
    }
  }, [hasEngine, hasRow, isOn, setOn]);
};
