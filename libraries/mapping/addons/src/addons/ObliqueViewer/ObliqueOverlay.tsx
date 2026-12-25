import { useEffect, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import type { Map as MaplibreMap } from "maplibre-gl";

import { stageHostOf } from "../comparing/stage/stage-host";

/**
 * The box the preview paints into: an element of the addon's own inside the
 * map's wrapper, the way the comparison mounts its panels (see
 * `comparing/stage/CompareStage.tsx` for why not the wrapper itself). It
 * sits over the map and under the control layer, so the layer bar, the
 * ribbon and the control column stay usable above the backdrop.
 */

/** above the map canvas at 0, below the controls at 1000 */
const OVERLAY_Z_INDEX = 500;

export const ObliqueOverlay = ({
  map,
  boxRef,
  children,
}: {
  map: MaplibreMap;
  /**
   * The box around the preview, for hiding it in the same frame, ahead of
   * the React work that takes it down
   */
  boxRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) => {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const element = document.createElement("div");
    element.className = "carma-oblique-overlay";
    element.style.position = "absolute";
    element.style.inset = "0";
    element.style.zIndex = String(OVERLAY_Z_INDEX);
    element.style.pointerEvents = "none";
    stageHostOf(map).appendChild(element);
    setHost(element);
    return () => {
      element.remove();
      setHost(null);
    };
  }, [map]);

  if (!host) return null;
  return createPortal(
    <div
      ref={boxRef}
      style={{ position: "absolute", inset: 0, pointerEvents: "auto" }}
    >
      {children}
    </div>,
    host
  );
};
