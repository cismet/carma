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
 * stored a hint of its own: the default base map ("amtlich", spw2_light over
 * the map background color) at the default view. Taken from the hint the map
 * writes for `/` with a fresh storage. If the defaults change and this is not
 * updated, a first visit shows the old base map for a moment and the app map
 * replaces it; from the second visit on the stored hint is used.
 */
const FIRST_VISIT_BOOT_MAP: NonNullable<StartBootMapOptions["fallback"]> = {
  routes: ["/"],
  hint: {
    style: {
      version: 8,
      sources: {
        "source-amtlich": {
          type: "raster",
          tiles: [
            "https://geodaten.metropoleruhr.de/spw2?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=spw2_light&STYLE=default&FORMAT=image/png&TILEMATRIXSET=webmercator_hq&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
          ],
          tileSize: 256,
          maxzoom: 22,
        },
      },
      layers: [
        {
          id: "__carma-background",
          type: "background",
          paint: { "background-color": "#d8dde3" },
        },
        {
          id: "amtlich",
          type: "raster",
          source: "source-amtlich",
          paint: { "raster-opacity": 0.9 },
        },
      ],
    },
    defaultView: { center: [7.20028, 51.27174], zoom: 12 },
  },
};

export const bootMapOptions: StartBootMapOptions = {
  hintKey: BOOT_MAP_HINT_KEY,
  fallback: FIRST_VISIT_BOOT_MAP,
  skipRoutes: SKIP_ROUTES,
  onFirstTile: () => document.getElementById("splash-loading")?.remove(),
};
