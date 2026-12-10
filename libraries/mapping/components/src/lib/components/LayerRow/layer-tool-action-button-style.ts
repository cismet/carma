import { cn } from "@carma-commons/utils";

/**
 * The look of the buttons inside a layer row (filter, a tool's readout, play,
 * ...): grey, blue while the panel they open is up. The geoportal's layer bar
 * and every host that shows a `LayerRow` read it from here.
 */
export const LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES = {
  base: "px-1.5 flex items-center justify-center text-sm [&_svg]:text-current",
  active: "!text-[#1677ff] hover:!text-[#1677ff] !shadow-none",
  inactive: "text-gray-600 hover:!text-gray-500",
} as const;

export const getLayerToolActionButtonClassName = (
  active: boolean,
  className?: string
) =>
  cn(
    LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES.base,
    active
      ? LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES.active
      : LAYER_TOOL_ACTION_BUTTON_CLASS_NAMES.inactive,
    className
  );
