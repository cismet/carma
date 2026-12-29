import type { ComponentType, CSSProperties, ReactNode } from "react";

import type { AddonEntry, AddonKind } from "@carma-mapping/addons";
import type { VersionData } from "@carma-commons/utils";
import type { OptionsOverlayHelper } from "@carma-commons/ui/helper-overlay";
import type { ShareableViewState } from "@carma-mapping/engines-interop/view-state";
import type { StartBootMapOptions } from "@carma-mapping/engines/maplibre/boot";
import type { CityMapConfig } from "@carma-mapping/engines/maplibre";
import type { GazDataConfig } from "@carma-mapping/fuzzy-search";
import type {
  CategoryDefinition,
  LayerCatalogConfig,
  WorkflowDefinition,
} from "@carma-mapping/layers";

import type { BackgroundConfig } from "../app/config/geoportalBackground";
import type { DefaultLayer } from "../app/constants/default-layers";
import type { FachzwillingRoute } from "../app/constants/fachzwillinge";

/**
 * carmaTwin is the product, an instance of it is a city: everything the app
 * needs to know about that city is in one `CarmaTwin` object, written as code.
 * The app itself never names a city, it reads the active twin
 * (`app/twin.ts`).
 *
 * An instance has two parts. `CarmaTwinBoot` is loaded before anything else
 * and puts the first map on screen, so it stays free of heavy imports.
 * `CarmaTwin` comes with the app.
 */
export type CarmaTwinBoot = {
  /**
   * The storage name of the instance: every persisted key hangs on it. Two
   * instances on one origin need different ids; changing the id of a published
   * instance drops what its visitors have stored.
   */
  id: string;
  /** the map of a first visit, before the app's own map has been seen */
  firstVisitMap?: NonNullable<StartBootMapOptions["fallback"]>["hint"];
  /** routes that must not show a boot map, on top of the app's own */
  skipBootMapRoutes?: string[];
};

export type CarmaTwinNames = {
  /** the city as it appears in texts, e.g. "Wuppertal" */
  city: string;
  /** the small first line next to the logo, e.g. "DigiTal Zwilling" */
  portal: string;
  /** the browser tab of the plain portal */
  siteTitle: string;
  /** the browser tab of a thematic route without a `siteTitle` of its own */
  routeSiteTitle: (routeTitle: string) => string;
};

export type CarmaTwinBranding = {
  /** the bold second line next to the logo, e.g. "Geoportal" */
  title: string;
  accentColor: string;
  logoUrl: string;
};

export type CarmaTwinView = {
  /** where a visit without a position in the url starts */
  initial: { lngDeg: number; latDeg: number; zoomLeaflet256: number };
  /** where the home button goes; `pitch` is its tilt in 3D */
  home: ShareableViewState;
  homeTooltip: string;
};

/** one entry of the shadow simulation's terrain choice */
export type CarmaTwinTerrain = NonNullable<CityMapConfig["terrain"]>;

export type CarmaTwinMap = {
  background: BackgroundConfig;
  /**
   * what the map draws when it was given nothing to draw, and the ground of
   * the 3D view; without `terrain` the 3D view stays flat and has no shadows
   */
  base: CityMapConfig;
  /**
   * [lng, lat] the three.js scenes measure from, somewhere in the city;
   * defaults to the initial view
   */
  sceneOrigin?: [number, number];
  /** the surface with buildings and trees, a second ground for the shadows */
  surfaceTerrain?: CarmaTwinTerrain;
};

export type CarmaTwinCatalog = {
  config: LayerCatalogConfig;
  /** the sections of the layer catalog, in display order */
  categories: CategoryDefinition[];
};

export type CarmaTwinServices = {
  /** where shared configurations are stored and read, with trailing slash */
  configBaseUrl: string;
  /**
   * The cids server behind login, user accounts and published maps; without it
   * the app has no login.
   */
  apiUrl?: string;
  /** folder of the png icons a catalog entry can name */
  iconBaseUrl?: string;
  /**
   * Service that renders a metadata record as pdf, by the record's id; without
   * it the layer info shows the record's text alone.
   */
  metadataPdfBaseUrl?: string;
};

/** what the app hands to the help menu, see `CarmaTwinTexts.menu` */
export type CarmaTwinMenuContext = {
  versionString: string;
  footerTitle?: string;
  footerLogoUrl?: string;
  showOverlayFromOutside?: (key?: string) => void;
  loginFormToggle?: () => void;
  isLoginFormVisible?: boolean;
  loginForm?: ReactNode;
  loginFormTrigger?: ReactNode;
};

type HelpPrimary = OptionsOverlayHelper["primary"];
type HelpSecondary = NonNullable<OptionsOverlayHelper["secondary"]>;

/** one control's entry of the help overlay */
export type CarmaTwinHelpElement = {
  /** the control's name, fixed by the app, e.g. "ZOOM" */
  key: string;
  content: JSX.Element | string;
  containerPos?: HelpPrimary["containerPos"];
  contentPos?: HelpPrimary["contentPos"];
  contentWidth?: string;
  position?: CSSProperties;
  secondary?: {
    content: JSX.Element | string;
    secondaryPos?: HelpSecondary["secondaryPos"];
  };
};

export type CarmaTwinTexts = {
  /** the help menu behind the burger button */
  menu: (context: CarmaTwinMenuContext) => object;
  menuTooltip: string;
  /** the help overlay: one entry per control, found by its `key` */
  helpElements: Record<string, CarmaTwinHelpElement>;
  /** label and long text of the home button when a route moves it */
  HomeLabel: ComponentType<{ label?: string }>;
  HomeText: ComponentType<{ destination?: string }>;
  overlayBackground: { color: string; transparency: number };
  mobileWarning: {
    headerText: string;
    bodyText: string;
    confirmButtonText: string;
  };
  /** link text of a layer's open data entry */
  openDataLink: string;
};

export type CarmaTwinInfoBox = {
  /** the dialog behind an object's info box, by the name the object carries */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  additionalInfoFactory: (modal: string) => ComponentType<any> | null;
  /** the footer of those dialogs */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SecondaryInfoFooter: ComponentType<any>;
  /** who the photos and panoramas belong to, shown in the photo viewer */
  photoCaption?: ReactNode;
};

export type CarmaTwinErrorPage = {
  appName: string;
  /** white logo on the dark header; a url, or a path inside `public` */
  logoSrc: string;
  logoWidth?: number;
  mail: { to: string; subject: string };
  attachmentFilename: string;
};

export type CarmaTwin = CarmaTwinBoot & {
  /** the `version.json` of the instance's app, which each deployment fills in */
  version: VersionData;
  names: CarmaTwinNames;
  branding: CarmaTwinBranding;
  view: CarmaTwinView;
  map: CarmaTwinMap;
  catalog: CarmaTwinCatalog;
  services: CarmaTwinServices;
  /** the address search; without it the search field stays empty */
  gazetteer?: GazDataConfig;
  /** the thematic routes (Fachzwillinge) */
  routes?: FachzwillingRoute[];
  /** layers and workflows on the map without anyone adding them */
  defaultLayers?: DefaultLayer[];
  defaultWorkflows?: WorkflowDefinition<AddonEntry>[];
  addons?: {
    /** addons of the plain portal only, no thematic route gets them */
    plain?: AddonEntry[];
    /** addons for every route, on top of the app's defaults */
    everywhere?: AddonEntry[];
    /** app defaults this instance does without */
    exclude?: AddonKind[];
  };
  texts: CarmaTwinTexts;
  infoBox: CarmaTwinInfoBox;
  /** Matomo; an instance without it is not tracked */
  tracking?: { siteId: string; trackerUrl: string };
  errorPage: CarmaTwinErrorPage;
};
