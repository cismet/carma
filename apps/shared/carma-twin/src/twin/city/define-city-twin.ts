import {
  backgroundSettings,
  mobileInfo,
  tooltipText,
} from "@carma-collab/wuppertal/geoportal";
import { ENDPOINT } from "@carma-commons/resources";
import {
  defaultCategoryDefinitions,
  defaultFavoriteSubCategories,
  type CategoryDefinition,
} from "@carma-mapping/layers";

import type { BackgroundConfig } from "../../app/config/geoportalBackground";
import type {
  CarmaTwin,
  CarmaTwinBoot,
  CarmaTwinTerrain,
  CarmaTwinView,
} from "../types";
import { germanNamedLayers } from "./base-maps";
import { cityHelpMenu, type CityHelp } from "./help-menu";
import { cityHelpElements, cityHomeLabel, cityHomeText } from "./overlay";

/** where the home button goes, usually the town hall */
export type CityHome = {
  /** as it follows "auf ", e.g. "Rathaus Wuppertal" */
  place: string;
  lngDeg: number;
  latDeg: number;
  /** ground height there in metres */
  altitude: number;
};

export type CityTwinInput = {
  boot: CarmaTwinBoot;
  /** the `version.json` of the app */
  version: CarmaTwin["version"];
  /** the city as it appears in texts, e.g. "Wuppertal" */
  city: string;
  branding: {
    accentColor: string;
    logoUrl: string;
    /** the small line above the title */
    portal?: string;
    /** the bold line, defaults to "Geoportal <city>" */
    title?: string;
  };
  initialView: CarmaTwinView["initial"];
  home: CityHome;
  background: BackgroundConfig;
  terrain?: CarmaTwinTerrain;
  surfaceTerrain?: CarmaTwinTerrain;
  /**
   * Folder with the catalog files (`data/additionalLayerConfig.json`, ...) and
   * the address list (`data/adressen.json`), without trailing slash.
   */
  assetBaseUrl: string;
  /** where shared configurations are stored, with trailing slash */
  configBaseUrl: string;
  help: CityHelp;
  /** link text of a layer's open data entry */
  openDataLink?: string;
  /** recipient of error reports */
  reportTo: string;
  /** everything a city wants differently from the defaults here */
  overrides?: Partial<Omit<CarmaTwin, keyof CarmaTwinBoot>>;
};

/** sections every city has; discover maps and partial twins are Wuppertal's */
const cityCategories: CategoryDefinition[] = defaultCategoryDefinitions
  .filter(({ id }) => id !== "discover" && id !== "partialTwins")
  .map((category) =>
    category.id === "favorites"
      ? {
          ...category,
          subCategories: defaultFavoriteSubCategories.filter(
            ({ id }) => id !== "favoriteDigitalTwins"
          ),
        }
      : category
  );

const HOME_ZOOM = 18;
const HOME_PITCH_DEG = 45;

/**
 * A complete instance from what is particular about a city. What is not given
 * here is the same everywhere: the help texts on operating the app, the
 * sections of the catalog, the nationwide base maps. A city that outgrows this
 * writes its `CarmaTwin` by hand, as Wuppertal does.
 */
export const defineCityTwin = ({
  boot,
  version,
  city,
  branding,
  initialView,
  home,
  background,
  terrain,
  surfaceTerrain,
  assetBaseUrl,
  configBaseUrl,
  help,
  openDataLink = "Datenquelle",
  reportTo,
  overrides,
}: CityTwinInput): CarmaTwin => {
  const { portal = "carmaTwin", title = `Geoportal ${city}` } = branding;
  return {
    ...boot,
    version,
    names: {
      city,
      portal,
      siteTitle: title,
      routeSiteTitle: (routeTitle) => `${routeTitle} | ${title}`,
    },
    branding: {
      title,
      accentColor: branding.accentColor,
      logoUrl: branding.logoUrl,
    },
    view: {
      initial: initialView,
      home: {
        lat: home.latDeg,
        lng: home.lngDeg,
        altitude: home.altitude,
        zoom: HOME_ZOOM,
        pitch: HOME_PITCH_DEG,
      },
      homeTooltip: `Auf ${home.place} positionieren`,
    },
    map: {
      background: {
        ...background,
        namedLayers: { ...germanNamedLayers, ...background.namedLayers },
      },
      base: {
        terrain,
        baseMap: {
          url: "https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png",
          tileSize: 256,
        },
      },
      sceneOrigin: [home.lngDeg, home.latDeg],
      surfaceTerrain,
    },
    catalog: {
      config: {
        services: {},
        assetBaseUrl,
        vectorTileServerUrl: "https://tiles.cismet.de",
      },
      categories: cityCategories,
    },
    services: { configBaseUrl },
    gazetteer: {
      crs: "3857",
      prefix: `gazData.${boot.id}`,
      sources: [
        {
          topic: ENDPOINT.ADRESSEN,
          url: `${assetBaseUrl}/data/adressen.json`,
          crs: "3857",
        },
      ],
    },
    addons: {
      // the services ask for their credit to be visible on the map, so it stays
      // there; the default takes it away after some seconds
      exclude: ["attribution"],
      everywhere: [{ addon: "attribution" }],
    },
    texts: {
      menu: cityHelpMenu(help),
      menuTooltip: tooltipText,
      helpElements: cityHelpElements(home.place),
      HomeLabel: cityHomeLabel(home.place),
      HomeText: cityHomeText(home.place),
      overlayBackground: backgroundSettings,
      mobileWarning: mobileInfo,
      openDataLink,
    },
    infoBox: {
      additionalInfoFactory: () => null,
      SecondaryInfoFooter: () => null,
    },
    errorPage: {
      appName: title,
      logoSrc: branding.logoUrl,
      logoWidth: 72,
      mail: { to: reportTo, subject: `Fehler im ${title}` },
      attachmentFilename: `problemReport.${boot.id}.txt`,
    },
    ...overrides,
  };
};
