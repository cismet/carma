import type { AnnotationsToolbarClassNames } from "@carma-mapping/annotations/runtime";
import {
  LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES,
  getLayerToolActionButtonClassName,
} from "@carma-mapping/components";

// the row's button look lives in the components lib, which draws the same row
// for hosts without this app's store; the geoportal adds its switched-on look
export const GEOPORTAL_LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES = {
  ...LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES,
  /**
   * A button whose `switchedOn` is true: blue like the header's mode
   * switches. The ring widens the blue past the icon's edges without
   * moving the row, so the white icon keeps a margin to read against.
   */
  switchedOn:
    "rounded bg-[#1677ff] hover:bg-[#4096ff] ring-[3px] ring-[#1677ff] hover:ring-[#4096ff] !text-white hover:!text-white",
} as const;

export const getGeoportalLayerToolActionButtonClassName =
  getLayerToolActionButtonClassName;

/**
 * Background of a layer-bar button. While no entry holds an info-view
 * selection every button renders on its own visibility; while one is open the
 * selected button is white and all others grey out.
 */
export const getGeoportalLayerButtonBackgroundClassName = ({
  showsNoSelection,
  visible,
  isSelected = false,
}: {
  showsNoSelection: boolean;
  visible: boolean;
  isSelected?: boolean;
}): string =>
  showsNoSelection
    ? visible
      ? "bg-white"
      : "bg-neutral-200/70"
    : isSelected
    ? "bg-white"
    : "bg-neutral-200";

export const GEOPORTAL_LAYER_TOOL_ACTION_TOOLBAR_CLASS_NAMES = {
  toolButtonBase:
    "flex h-8 w-12 min-w-12 items-center justify-center rounded-[10px] bg-white px-2 transition-colors [&_svg]:text-current",
  toolButtonActive: GEOPORTAL_LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES.active,
  toolButtonInactive: `${GEOPORTAL_LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES.inactive} button-shadow`,
  toolButtonIcon:
    "inline-flex items-center justify-center text-base leading-none [&_svg]:text-current",
} satisfies Partial<AnnotationsToolbarClassNames>;
