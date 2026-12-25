import { createElement, type FunctionComponent } from "react";

import {
  cagedAssistantBridge,
  useCageDisabled,
  type AssistantBridgeProps,
} from "../lib/caged-addons";

const AssistantBridgeUnlessDisabled: FunctionComponent<
  AssistantBridgeProps
> = ({ config, carma, libreMap, store }) => {
  const disabled = useCageDisabled();
  return disabled || !cagedAssistantBridge
    ? null
    : createElement(cagedAssistantBridge, { config, carma, libreMap, store });
};

/**
 * Lets an AI work on the open page through the carmaTwin MCP server (cage
 * `apps/twin-mcp`) while the address asks for it with `?assistant`. Headless.
 * Implemented in cage, which never imports this library: it reaches the
 * addons through the carma API like everyone else. Undefined without cage, and
 * off while the no-cage flag is on.
 */
export const AssistantBridge = cagedAssistantBridge
  ? AssistantBridgeUnlessDisabled
  : undefined;
