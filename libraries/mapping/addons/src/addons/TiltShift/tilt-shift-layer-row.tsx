import { useEffect, useMemo, useRef, type CSSProperties } from "react";

import type { InteractionButton, Layer } from "@carma-mapping/layers";

import {
  useTiltShiftActions,
  useTiltShiftDebug,
  useTiltShiftSwitch,
} from "./tilt-shift-actions";

export const TILT_SHIFT_LAYER_ID = "__tiltShift__";

/** the ribbon the row opens, registered by the host */
export const TILT_SHIFT_TOOLS_INTERACTION_ID = "tilt-shift-tools";

/** blue while the ribbon is open, black while it is not */
export const TILT_SHIFT_ICON_COLOR = { open: "#1677ff", closed: "#000000" };

const READOUT_STYLE: CSSProperties = {
  marginLeft: "6px",
  paddingLeft: "8px",
  borderLeft: "1px solid rgb(0 0 0 / 0.12)",
};

export const TILT_SHIFT_LAYER: Layer = {
  id: TILT_SHIFT_LAYER_ID,
  title: "Miniaturansicht",
  type: "object",
  icon: "tiltShift",
  iconColor: TILT_SHIFT_ICON_COLOR.closed,
  visible: true,
  pinned: "last",
  skipSelection: true,
  rowClickInteractionId: TILT_SHIFT_TOOLS_INTERACTION_ID,
};

const buildInteractionButtons = (blur: number): InteractionButton[] => [
  {
    // same id as `rowClickInteractionId`, so the readout is lit while the
    // ribbon is open and clicking it closes the ribbon again
    id: TILT_SHIFT_TOOLS_INTERACTION_ID,
    icon: (
      <span className="tabular-nums" style={READOUT_STYLE}>
        {`${Math.round(blur)} px`}
      </span>
    ),
    tooltip: "Miniaturansicht einstellen",
  },
];

export type UseTiltShiftLayerRowOptions = {
  /** whether the host currently shows the row */
  hasRow: boolean;
  /** whether the host is showing the ribbon */
  panelOpen: boolean;
  onAdd: (layer: Layer) => void;
  onRemove: (id: string) => void;
  /** the host keeps a snapshot, so a changed row has to be handed over again */
  onUpdate?: (layer: Layer) => void;
};

/**
 * Keeps the row and the look in step. The row is there while the addon is
 * mounted (look on, 3D view) and the session runs with `?ff=debug`, so it
 * leaves with the flat map and comes back with the 3D view; removing it with
 * its ✕ switches the addon off. Without debug there is no row.
 */
export const useTiltShiftLayerRow = ({
  hasRow,
  panelOpen,
  onAdd,
  onRemove,
  onUpdate,
}: UseTiltShiftLayerRowOptions) => {
  const { active, look, setPanelOpen } = useTiltShiftActions();
  const { setOn } = useTiltShiftSwitch();
  const isDebug = useTiltShiftDebug();
  const wanted = active && isDebug;

  useEffect(() => {
    setPanelOpen(panelOpen);
  }, [panelOpen, setPanelOpen]);

  const layer = useMemo(
    () => ({
      ...TILT_SHIFT_LAYER,
      iconColor: panelOpen
        ? TILT_SHIFT_ICON_COLOR.open
        : TILT_SHIFT_ICON_COLOR.closed,
      interactionButtons: buildInteractionButtons(look.blur),
    }),
    [panelOpen, look.blur]
  );

  const layerRef = useRef(layer);
  layerRef.current = layer;
  const onAddRef = useRef(onAdd);
  onAddRef.current = onAdd;
  const onRemoveRef = useRef(onRemove);
  onRemoveRef.current = onRemove;
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  // the row carries the blur readout
  useEffect(() => {
    if (wanted && hasRow) {
      onUpdateRef.current?.(layer);
    }
  }, [wanted, hasRow, layer]);

  const prevRef = useRef({ wanted, hasRow });
  /** what was last asked of the host, so a re-render before the host's state
   *  catches up does not send the same request twice */
  const requestedRef = useRef<"add" | "remove" | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { wanted, hasRow };

    // removed with the row's ✕ while the look was on
    if (wanted && prev.wanted && prev.hasRow && !hasRow) {
      requestedRef.current = null;
      setOn(false);
      return;
    }

    if (wanted === hasRow) {
      requestedRef.current = null;
      return;
    }

    if (wanted && requestedRef.current !== "add") {
      requestedRef.current = "add";
      onAddRef.current(layerRef.current);
      return;
    }

    if (!wanted && requestedRef.current !== "remove") {
      requestedRef.current = "remove";
      onRemoveRef.current(TILT_SHIFT_LAYER_ID);
    }
  }, [wanted, hasRow, setOn]);
};
