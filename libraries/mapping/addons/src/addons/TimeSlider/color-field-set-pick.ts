import {
  getDynamicStylingOptionsConfigs,
  getDynamicStylingSelections,
} from "@carma-mapping/components";
import type { DynamicStylingOptionsConfig } from "@carma-mapping/layers";

import type { ColorFieldSet } from "./timeslider-actions";

/** the part of a layer stack entry the pick reads */
export type ColorFieldSetPickingLayer = {
  dynamicStyling?: unknown;
  dynamicStylingSelection?: unknown;
};

/**
 * The set of a vector series that the launching layer's dropdown picks, e.g.
 * NDVI or MSI for the same years. The dropdown is the layer's `dynamicStyling`
 * list whose `label` the series names in `colorFieldSetControl`; the option
 * chosen there, or the list's `default` before anything is chosen, picks the
 * set with the same `id`.
 *
 * Undefined when the series names no dropdown, the layer has none of that
 * name, or no set has the option's id: the series then stays on its
 * `initialColorFieldSet`.
 */
export const pickColorFieldSet = (
  layer: ColorFieldSetPickingLayer,
  colorFieldSetControl: string | undefined,
  colorFieldSets: readonly ColorFieldSet[] | undefined
): number | undefined => {
  if (!colorFieldSetControl || !colorFieldSets?.length) return undefined;
  // the same list and the same numbering the host's dropdown sync uses
  const configs = getDynamicStylingOptionsConfigs(
    layer.dynamicStyling as
      | DynamicStylingOptionsConfig
      | DynamicStylingOptionsConfig[]
      | undefined
  );
  const listIndex = configs.findIndex(
    (config) => config.label === colorFieldSetControl
  );
  if (listIndex < 0) return undefined;
  const optionId =
    getDynamicStylingSelections(layer.dynamicStylingSelection)[listIndex] ??
    configs[listIndex].default;
  const setIndex = colorFieldSets.findIndex((set) => set.id === optionId);
  return setIndex < 0 ? undefined : setIndex;
};
