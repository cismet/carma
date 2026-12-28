import type { ComponentType } from "react";

import type { LayerStackEntry } from "@carma-mapping/layers";

import {
  addonRegistry,
  canRunKind,
  type AddonComponentProps,
  type ResolvedAddon,
} from "./registry";
import { useAddonInputs } from "./use-addon-inputs";

/**
 * Renders one addon declared on a stack entry, with the same interaction
 * inputs `AddonHost` hands route addons. Placement is the caller's business:
 * interaction and secondary views can each supply a slot.
 */
export const TargetAddonHost = ({
  addon,
  target,
}: {
  addon: ResolvedAddon;
  target: LayerStackEntry;
}) => {
  const inputs = useAddonInputs();

  const Component = addonRegistry[addon.kind].Component as
    | ComponentType<AddonComponentProps>
    | undefined;

  // action kinds have no panel; their trigger did the work on click
  if (!Component || !canRunKind(addon.kind, inputs.store !== undefined)) {
    return null;
  }

  return <Component {...inputs} config={addon.config} target={target} />;
};
