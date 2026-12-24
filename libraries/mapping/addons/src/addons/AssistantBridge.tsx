import { createElement, type FunctionComponent } from "react";

import { useAddonControl } from "../lib/addon-control";
import {
  cagedAssistantBridge,
  useCageDisabled,
  type AssistantBridgeProps,
} from "../lib/caged-addons";

/** what the addon host passes; the route's addons are added here */
type AssistantBridgeHostProps = Omit<AssistantBridgeProps, "addons">;

const AssistantBridgeWithAddons: FunctionComponent<
  AssistantBridgeHostProps
> = ({ config, carma, libreMap, store }) => {
  const disabled = useCageDisabled();
  const addons = useAddonControl();
  return disabled || !cagedAssistantBridge
    ? null
    : createElement(cagedAssistantBridge, {
        config,
        carma,
        libreMap,
        store,
        addons,
      });
};

/**
 * Lets an AI work on the open page through the carmaTwin MCP server (cage
 * `apps/twin-mcp`) while the address asks for it with `?assistant`. Headless.
 * Implemented in cage, which never imports this library, so the route's addons
 * are handed over as a prop. Undefined without cage, and off while the no-cage
 * flag is on.
 */
export const AssistantBridge = cagedAssistantBridge
  ? AssistantBridgeWithAddons
  : undefined;
