/** Inline script of `index.html`, see `inlineHtmlScripts` in the vite config. */
import { showFirstPaint } from "@carma-mapping/engines/maplibre/boot/first-paint";

import { DEFAULT_SHELL } from "./default-shell";
import {
  FIRST_PAINT_SKIP_ROUTES,
  LAST_FRAME,
  UI_SHELL_KEY,
} from "./first-paint-config";

showFirstPaint({
  pictureCache: LAST_FRAME.cacheName,
  shellKey: UI_SHELL_KEY,
  skipRoutes: FIRST_PAINT_SKIP_ROUTES,
  defaultShell: DEFAULT_SHELL,
});
