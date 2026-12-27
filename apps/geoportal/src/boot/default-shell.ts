import type { FirstPaintOptions } from "@carma-mapping/engines/maplibre/boot/first-paint";

import css from "./default-shell/controls.css?raw";
import html from "./default-shell/controls.html?raw";

/** what the phone layout decides in code, not with a media query */
const PHONE_CSS = `
@media (max-width: 639px) {
  [data-test-id="full-screen-control"] { display: none !important; }
  .fuzzy-search-container { width: calc(100vw - 25px) !important; }
}
`;

/**
 * The controls of a first visit to the plain geoportal, before the app has
 * stored its own. Written by `scripts/store-default-shell.mjs`; if the controls
 * change and this is not updated, a first visit shows the old ones until the
 * app has started.
 */
export const DEFAULT_SHELL: NonNullable<FirstPaintOptions["defaultShell"]> = {
  routes: ["/"],
  html,
  css: css + PHONE_CSS,
  hostStyle: "",
  rootFontSize: "14px",
};
