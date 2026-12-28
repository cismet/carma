/**
 * Names and routes shared by the inline script that shows the last picture and
 * the controls (`first-paint.ts`) and the app that stores them. Part of the
 * page's html, so nothing may be imported here.
 */

/** Cache API store with the pictures of the map */
const PICTURE_CACHE = "geoportal.lastFrame";
/** localStorage key of the controls, one entry per route */
export const UI_SHELL_KEY = "geoportal.uiShell";

/**
 * The projector output and the curating show draw for an audience, where only
 * their own map may appear; the other routes have no map.
 */
export const FIRST_PAINT_SKIP_ROUTES = [
  "/pm-show",
  "/outlet",
  "/panorama",
  "/about/images",
  "/about/images.md",
  "/about/services",
  "/about/services.md",
];

export const LAST_FRAME = {
  cacheName: PICTURE_CACHE,
  skipRoutes: FIRST_PAINT_SKIP_ROUTES,
};
