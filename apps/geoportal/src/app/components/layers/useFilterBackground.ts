import { useSelector } from "react-redux";
import { useFilterBackground as useLayerRowFilterBackground } from "@carma-mapping/components";

import { getLayers } from "../../store/slices/mapping";

export type { BgData, BgRect } from "@carma-mapping/components";

/**
 * The lib's measuring hook, re-measured whenever a drag ends or the layer
 * count changes, since both move the active row without resizing its panel.
 */
export function useFilterBackground(
  activeLayerId: string | undefined,
  isDragging?: boolean
) {
  const layers = useSelector(getLayers);
  return useLayerRowFilterBackground(activeLayerId, [
    isDragging,
    layers.length,
  ]);
}
