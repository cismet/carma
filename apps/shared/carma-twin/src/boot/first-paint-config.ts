/**
 * Names and routes shared by the inline script that shows the last picture and
 * the controls (`twin/first-paint.ts`) and the app that stores them. Part of
 * the page's html, so nothing but types may be imported here.
 */
import type { CarmaTwinBoot } from "../twin/types";

/** localStorage key of the controls, one entry per route */
export const uiShellKey = (boot: CarmaTwinBoot): string => `${boot.id}.uiShell`;

/**
 * The projector output draws for an audience, where only its own map may
 * appear; the other routes have no map. An instance adds its own
 * (`skipBootMapRoutes`).
 */
const SKIP_ROUTES = [
  "/outlet",
  "/panorama",
  "/about/images",
  "/about/images.md",
  "/about/services",
  "/about/services.md",
];

export const firstPaintSkipRoutes = (boot: CarmaTwinBoot): string[] => [
  ...SKIP_ROUTES,
  ...(boot.skipBootMapRoutes ?? []),
];

/** where the pictures of the map are kept (Cache API), and which routes have none */
export const lastFrameConfig = (boot: CarmaTwinBoot) => ({
  cacheName: `${boot.id}.lastFrame`,
  skipRoutes: firstPaintSkipRoutes(boot),
});
