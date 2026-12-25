import type { StartBootMapOptions } from "@carma-mapping/engines/maplibre/boot";

/**
 * Where the map stores what the boot map of the next start shows, one entry
 * per route (`geoportal.bootMap:/`, `geoportal.bootMap:/gesundheit`, ...).
 * Kept free of imports from the app config: the entry loads this before the
 * app, so everything imported here delays the first map.
 */
export const BOOT_MAP_HINT_KEY = "geoportal.bootMap";

/**
 * Routes without a boot map: the projector output and the curating show
 * (`pm-show`) draw for an audience and must not show anything but their own
 * map; the panorama popout and the about pages have no map at all.
 */
const SKIP_ROUTES = [
  "/pm-show",
  "/panorama",
  "/about/images",
  "/about/images.md",
  "/about/services",
  "/about/services.md",
];

/**
 * The boot map of a first visit to the plain geoportal, before the map has
 * stored a hint of its own: the light variant of the default base map (the
 * vector Stadtplan without its ALKIS sources, built by the tiling pipeline
 * next to `stadtplan/style.json`, which names it as its `bootStyle`) at the
 * default view. The app map draws the full Stadtplan over it. If the default
 * base map changes and this is not updated, a first visit shows the old one
 * for a moment; from the second visit on the stored hint is used.
 */
const FIRST_VISIT_BOOT_MAP: NonNullable<StartBootMapOptions["fallback"]> = {
  routes: ["/"],
  hint: {
    style: "https://tiles.cismet.de/stadtplan/boot.style.json",
    defaultView: { center: [7.20028, 51.27174], zoom: 12 },
  },
};

export const bootMapOptions: StartBootMapOptions = {
  hintKey: BOOT_MAP_HINT_KEY,
  fallback: FIRST_VISIT_BOOT_MAP,
  skipRoutes: SKIP_ROUTES,
  onFirstTile: () => document.getElementById("splash-loading")?.remove(),
};
