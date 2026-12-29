import { useEffect } from "react";

import {
  keepUiShell,
  releaseUiShell,
} from "@carma-mapping/engines/maplibre/boot";

import {
  firstPaintSkipRoutes,
  uiShellKey,
} from "../../boot/first-paint-config";
import { twin } from "../twin";

/** what is open for the moment only and closed again after a reload */
const TRANSIENT = [
  '[data-test-id="info-box"]',
  '[data-test-id="annotation-info-box"]',
  ".ant-tooltip",
  ".ant-select-dropdown",
];
/** the layer buttons are no button elements */
const LAYER_BUTTONS = ["#buttonWrapper [id^='layer-'] > *"];

/** its icons are centred, so each button that comes in moves them */
const HEADER = ["#topNavbar"];

/**
 * Replaces the greyed out controls of the page's start with the real ones, and
 * keeps a copy of them for the next start, see `twin/first-paint.ts`.
 */
export const useUiShell = (): void => {
  useEffect(() => {
    releaseUiShell({ groups: HEADER });
    const root = document.getElementById("root");
    if (!root) return;
    return keepUiShell({
      storageKey: uiShellKey(twin),
      root,
      exclude: TRANSIENT,
      dim: LAYER_BUTTONS,
      skipRoutes: firstPaintSkipRoutes(twin),
    });
  }, []);
};
