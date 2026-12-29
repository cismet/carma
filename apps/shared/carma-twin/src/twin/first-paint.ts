/**
 * Shows the last picture of the map and the greyed out controls before any
 * bundle has loaded. An instance calls this from a module of its own that its
 * html names as an inline script, see `scripts/vite/inline-html-scripts.ts`:
 *
 *     <script data-inline="src/twins/wuppertal/first-paint.ts"></script>
 *
 * Everything imported here and there becomes part of the html.
 */
import {
  showFirstPaint,
  type FirstPaintOptions,
} from "@carma-mapping/engines/maplibre/boot/first-paint";

import {
  firstPaintSkipRoutes,
  lastFrameConfig,
  uiShellKey,
} from "../boot/first-paint-config";
import type { CarmaTwinBoot } from "./types";

export const showTwinFirstPaint = (
  boot: CarmaTwinBoot,
  /** the controls of a first visit; without them it starts with none */
  defaultShell?: FirstPaintOptions["defaultShell"]
): void =>
  showFirstPaint({
    pictureCache: lastFrameConfig(boot).cacheName,
    shellKey: uiShellKey(boot),
    skipRoutes: firstPaintSkipRoutes(boot),
    defaultShell,
  });
