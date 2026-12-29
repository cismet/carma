import { defaultGazDataConfig } from "@carma-commons/resources";
import { NRW_DOM1_DHHN2016_TERRARIUM_TERRAIN } from "@carma-commons/resources";
import { genericSecondaryInfoFooterFactory } from "@carma-collab/wuppertal/commons";
import { geoportalBranding } from "@carma-collab/wuppertal/fachzwilling";
import {
  HomeLabel,
  HomeText,
  additionalInfoFactory,
  backgroundSettings,
  geoElements,
  getCollabedHelpComponentConfig,
  mobileInfo,
  tooltipText,
} from "@carma-collab/wuppertal/geoportal";
import { defaultLightBoxCaptionFactory } from "@carma-mapping/lightbox";
import { WUPPERTAL_CONFIG } from "@carma-mapping/engines/maplibre";
import {
  defaultCategoryDefinitions,
  wuppDiscoverProps,
  wuppLayerCatalogConfig,
} from "@carma-mapping/layers";

import { geoportalBackgroundConfig } from "../../app/config/geoportalBackground";
import { allFachzwillingRoutes } from "../../app/constants/fachzwillinge/routes";
import { MODEL_BOUNDS_3857, RELAY_BASE_URL } from "../../app/constants/relay";
import type { CarmaTwin } from "../../twin/types";
import versionData from "../../version.json";
import { wuppertalBoot } from "./boot";
import { WUPPERTAL_HOME_VIEW, WUPPERTAL_INITIAL_VIEW } from "./view";

const apiUrl =
  import.meta.env.VITE_DISCOVER_API_URL || "https://wunda-cloud-api.cismet.de";

/**
 * DigiTal Zwilling, the first instance of carmaTwin. Nothing imported here may
 * read the active twin (`app/twin.ts`) while it is evaluated: this module is
 * what makes it active.
 */
export const wuppertalTwin: CarmaTwin = {
  ...wuppertalBoot,
  version: versionData,
  names: {
    city: "Wuppertal",
    portal: "DigiTal Zwilling",
    // same as the title in index.html
    siteTitle: "DZ Geoportal",
    routeSiteTitle: (routeTitle) => `DZ ${routeTitle}`,
  },
  branding: geoportalBranding,
  view: {
    initial: WUPPERTAL_INITIAL_VIEW,
    home: WUPPERTAL_HOME_VIEW,
    homeTooltip: "Auf Rathaus Barmen positionieren",
  },
  map: {
    background: geoportalBackgroundConfig,
    base: WUPPERTAL_CONFIG,
    sceneOrigin: [7.150764, 51.256915],
    surfaceTerrain: NRW_DOM1_DHHN2016_TERRARIUM_TERRAIN,
  },
  catalog: {
    config: {
      ...wuppLayerCatalogConfig,
      discoverProps: { ...wuppDiscoverProps, apiUrl },
    },
    categories: defaultCategoryDefinitions,
  },
  services: {
    configBaseUrl: "https://ceepr.cismet.de/config/wuppertal/_dev_geoportal/",
    apiUrl,
    iconBaseUrl: "https://www.wuppertal.de/geoportal/geoportal_icon_legends/",
    metadataPdfBaseUrl:
      "https://geoportal-nrw-content-type-pdf-proxy.cismet.de/geoportal-smartfinder-iso-1.2/resources/content/document/",
  },
  gazetteer: defaultGazDataConfig,
  routes: allFachzwillingRoutes,
  defaultLayers: [
    {
      // "Schwebebahn nach Fahrplan, beim Kippen in 3D": the trace and the
      // stations flat while the camera is locked, the fleet standing up with
      // Gerüst and terrain while it is free. Held stops without markers, and the
      // bahnen the published timetable has out at the current time, so there is
      // none at night.
      //
      // The style declares the vehicleAnimation in its `metadata.carmaConf.tools`,
      // which is what starts the fleet: the row carries the config, and the
      // engine launches from it for as long as the layer is in the stack.
      styleUrl: "https://tiles.cismet.de/schwebebahn/default.style.json",
      // the style calls itself "Schwebebahn nach Fahrplan, beim Kippen in 3D",
      // which is how it is told apart from the ten other variants; the row on
      // the map only has to say what it shows
      title: "Schwebebahn",
    },
  ],
  addons: {
    /**
     * The plain geoportal's own addons, which no Fachzwilling gets: the
     * miniature look behind `ff=tiltShift`, and following a show with
     * `?relay=<CODE>` (pm-show's link "Geoportal folgt der Show"). The relay
     * pair idles without a code. The page takes the presenter's layers for the
     * `geoportal` target and writes its view and selection as the `geoportal`
     * writer, which the outlet reads.
     */
    plain: [
      // the miniature look, on in the 3D view (registry `mapViews`) whenever
      // the url carries `ff=tiltShift`; no button. `ff=debug` adds the layer
      // row with the sliders.
      {
        addon: "tiltShift",
        config: { appKey: wuppertalBoot.id },
        availability: { featureFlag: "featureFlagTiltShift" },
      },
      {
        addon: "mapRelay",
        config: { relayBaseUrl: RELAY_BASE_URL, writeAs: "geoportal" },
        availability: { deployments: ["localDev", "dev", "pr"] },
      },
      {
        addon: "relayFollower",
        config: { modelBounds3857: MODEL_BOUNDS_3857 },
        availability: { deployments: ["localDev", "dev", "pr"] },
      },
    ],
    everywhere: [
      // the Schrägluftbild viewer on the MapLibre map, not on the live
      // geoportal yet; its datasets are Wuppertal's flights
      {
        addon: "obliqueViewer",
        // a 3D mode, as in the Cesium viewer: the header button is there in 3D
        // only, and going to 2D or opening a page in 2D turns it off
        // (`useObliqueOffIn2d`)
        mapViews: ["3d"],
        config: { showControl: false },
        availability: { deployments: ["localDev", "dev", "pr"] },
      },
    ],
  },
  texts: {
    menu: getCollabedHelpComponentConfig,
    menuTooltip: tooltipText,
    helpElements: geoElements,
    HomeLabel,
    HomeText,
    overlayBackground: backgroundSettings,
    mobileWarning: mobileInfo,
    openDataLink: "Datenquelle im Open-Data-Portal Wuppertal",
  },
  infoBox: {
    additionalInfoFactory,
    SecondaryInfoFooter: genericSecondaryInfoFooterFactory({
      skipTeilzwilling: true,
      isTopicMap: false,
    }),
    photoCaption: defaultLightBoxCaptionFactory(),
  },
  tracking: {
    siteId: import.meta.env.VITE_MATOMO_SITE_ID || "2",
    trackerUrl: "https://wupptomo.cismet.de/matomo.php",
  },
  errorPage: {
    appName: "Geoportal Wuppertal",
    logoSrc: "images/wuppertal-white.svg",
    mail: { to: "bugs@cismet.de", subject: "Fehler im Geoportal Wuppertal" },
    attachmentFilename: "problemReport.geoportal-wuppertal.txt",
  },
};
