import type { StartBootMapOptions } from "@carma-mapping/engines/maplibre/boot";

import type { CarmaTwinBoot } from "../twin/types";

/**
 * Where the map stores what the boot map of the next start shows, one entry
 * per route (`geoportal.bootMap:/`, `geoportal.bootMap:/gesundheit`, ...).
 * Kept free of imports from the app config: the entry loads this before the
 * app, so everything imported here delays the first map.
 */
export const bootMapHintKey = (boot: CarmaTwinBoot): string =>
  `${boot.id}.bootMap`;

/**
 * Routes without a boot map: the panorama popout and the about pages have no
 * map at all. An instance adds its own (`skipBootMapRoutes`).
 */
const SKIP_ROUTES = [
  "/panorama",
  "/about/images",
  "/about/images.md",
  "/about/services",
  "/about/services.md",
];

export const bootMapOptions = (boot: CarmaTwinBoot): StartBootMapOptions => ({
  hintKey: bootMapHintKey(boot),
  // a first visit to the plain portal, before the map has stored a hint
  ...(boot.firstVisitMap
    ? { fallback: { routes: ["/"], hint: boot.firstVisitMap } }
    : {}),
  skipRoutes: [...SKIP_ROUTES, ...(boot.skipBootMapRoutes ?? [])],
  onFirstTile: () => document.getElementById("splash-loading")?.remove(),
});
