import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMapPin } from "@fortawesome/free-solid-svg-icons";

import type { Layer } from "@carma-mapping/layers";

import { useAddonState } from "../../lib/AddonStateContext";
import { togglePicking } from "./site-plan-info";

export const SITE_PLAN_LAYER_ID = "__sitePlan__";

/** where in the layer order the plan is drawn, see `style-slot.ts` */
export const SITE_PLAN_STYLE_SLOT = "sitePlanGeoref";

/** the ribbon the row opens, registered by the host */
export const SITE_PLAN_TOOLS_INTERACTION_ID = "site-plan-tools";

export const SITE_PLAN_CONTROL_POINTS_ID = "site-plan-control-points";

const READOUT_STYLE: CSSProperties = {
  marginLeft: "6px",
  paddingLeft: "8px",
  borderLeft: "1px solid rgb(0 0 0 / 0.12)",
};

const buildLayer = (
  opacity: number,
  panelOpen: boolean,
  isPicking: boolean,
  onTogglePicking: () => void
): Layer => ({
  id: SITE_PLAN_LAYER_ID,
  title: "Lageplan",
  type: "object",
  icon: "sitePlan",
  iconColor: panelOpen ? "#1677ff" : "#000000",
  visible: true,
  // the host puts a placeholder for the plan at the row's place in the stack
  conf: { styleSlot: SITE_PLAN_STYLE_SLOT },
  skipSelection: true,
  rowClickInteractionId: SITE_PLAN_TOOLS_INTERACTION_ID,
  interactionButtons: [
    {
      // same id as `rowClickInteractionId`, so the readout is lit while the
      // ribbon is open and clicking it closes the ribbon again
      id: SITE_PLAN_TOOLS_INTERACTION_ID,
      icon: (
        <span className="tabular-nums" style={READOUT_STYLE}>
          {`${Math.round(opacity * 100)} %`}
        </span>
      ),
      tooltip: "Lageplan einstellen",
    },
    {
      id: SITE_PLAN_CONTROL_POINTS_ID,
      icon: <FontAwesomeIcon icon={faMapPin} />,
      switchedOn: isPicking,
      tooltip: isPicking
        ? "Passpunkte beenden"
        : "Plan mit Passpunkten einpassen",
      onClick: onTogglePicking,
    },
  ],
});

export type UseSitePlanLayerRowOptions = {
  /** whether the host currently shows the row */
  hasRow: boolean;
  /** whether the host is showing the ribbon */
  panelOpen: boolean;
  onAdd: (layer: Layer) => void;
  onRemove: (id: string) => void;
  /** the host keeps a snapshot, so a changed row has to be handed over again */
  onUpdate: (layer: Layer) => void;
};

/**
 * Keeps the row and the plan in step: the row is there while a plan lies on the
 * map, and removing it with its ✕ takes the plan off the map.
 */
export const useSitePlanLayerRow = ({
  hasRow,
  panelOpen,
  ...callbacks
}: UseSitePlanLayerRowOptions) => {
  const [selection, setSelection] = useAddonState("sitePlanGeoref");
  // a new row goes on top, so it has to come after the parcel map
  const opacity = selection?.isAlkisPending ? undefined : selection?.opacity;
  const hasPlan = opacity !== undefined;

  const isPicking = Boolean(selection?.isPicking);

  const layer = useMemo(
    () =>
      opacity === undefined
        ? null
        : buildLayer(opacity, panelOpen, isPicking, () =>
            setSelection(togglePicking)
          ),
    [opacity, panelOpen, isPicking, setSelection]
  );

  // a click on the row opens the ribbon, and selects the plan with it
  useEffect(() => {
    if (panelOpen) {
      setSelection((previous) =>
        previous ? { ...previous, isSelected: true } : null
      );
    }
  }, [panelOpen, setSelection]);

  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const layerRef = useRef(layer);
  layerRef.current = layer;

  useEffect(() => {
    if (hasRow && layer) {
      callbacksRef.current.onUpdate(layer);
    }
  }, [hasRow, layer]);

  const prevRef = useRef({ hasPlan, hasRow });
  /** what was last asked of the host, so a re-render before the host's state
   *  catches up does not send the same request twice */
  const requestedRef = useRef<"add" | "remove" | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = { hasPlan, hasRow };

    // removed with the row's ✕ while the plan was on the map
    if (hasPlan && prev.hasPlan && prev.hasRow && !hasRow) {
      requestedRef.current = null;
      setSelection(null);
      return;
    }
    if (hasPlan === hasRow) {
      requestedRef.current = null;
      return;
    }
    if (layerRef.current && requestedRef.current !== "add") {
      requestedRef.current = "add";
      callbacksRef.current.onAdd(layerRef.current);
      return;
    }
    if (!hasPlan && requestedRef.current !== "remove") {
      requestedRef.current = "remove";
      callbacksRef.current.onRemove(SITE_PLAN_LAYER_ID);
    }
  }, [hasPlan, hasRow, setSelection]);
};
