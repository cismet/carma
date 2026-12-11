import type { Layer } from "@carma-mapping/layers";

import { resolveSecondaryViewTargetAddon } from "../../lib/target-addons";
import { TargetAddonHost } from "../../lib/TargetAddonHost";

/**
 * Id of the panel the date and time readout on a shadow row opens. The shadow
 * row, the shadow texture row and a style that launches the texture all carry
 * it.
 */
export const SHADOW_TOOLS_INTERACTION_ID = "shadow-tools";

const SHADOW_ADDON_KINDS: ReadonlySet<string> = new Set([
  "shadowSimulation",
  "shadowTexture",
]);

/**
 * The attached panel of a shadow row (`ADDON-UI.md`, surface 3): the sun's
 * date, time and playback, from whichever shadow addon the row carries.
 */
export const ShadowInteractionPanel = ({ layer }: { layer: Layer }) => {
  const addon = resolveSecondaryViewTargetAddon(layer);
  if (!addon || !SHADOW_ADDON_KINDS.has(addon.kind)) return null;
  return (
    <div
      // the caps are the layer info view's, as for the time series ribbon
      className="relative w-[100vw] shrink-0 rounded-[10px] bg-white px-4 py-2 shadow-lg sm:w-[86vw] sm:max-w-[560px] md:max-w-[720px]"
      data-test-id="shadow-interaction-panel"
    >
      <TargetAddonHost addon={addon} target={layer} />
    </div>
  );
};
