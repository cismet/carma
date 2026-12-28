import { faArrowsUpDownLeftRight } from "@fortawesome/free-solid-svg-icons";

import type { AddonTrigger } from "../../lib/registry";

/**
 * The button of the two tool shapes. Apart from the component, because the
 * registry needs it at once while the component is loaded when it is mounted.
 */
export const featureKeyboardNavTrigger: AddonTrigger<"featureKeyboardNav"> = {
  icon: faArrowsUpDownLeftRight,
  label: () => "Mit Pfeiltasten durch die Objekte navigieren",
  // the two tool shapes always have a target; the global shape never renders a
  // trigger, since `AddonHost` mounts it directly
  isApplicable: ({ target }) => target !== null,
};
