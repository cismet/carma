import { nrwServices, type ServicePick } from "./nrw.ts";

/** the Masterportale the gallery rebuilds, with the addresses they publish */
export type PortalSource = {
  id: string;
  portalUrl: string;
  /** missing where the portal lets no program read it */
  published?: { configUrl: string; servicesUrl: string };
  /** the town hall: scales depend on the latitude, coverage is checked here */
  center: { longitude: number; latitude: number };
  /** other towns of the portal, for layers that show nothing at the town hall */
  otherCenters?: { longitude: number; latitude: number }[];
  /** titles of tilesets the portal names all the same, by their folder */
  tilesetTitles?: Record<string, string>;
  /** where the records stand of data sets the portal names without a catalog */
  metadataCatalog?: string;
  /** who publishes the 3D models, shown on the map while one is drawn */
  tilesetCredit?: string;
  /** services of state and federal agencies on top */
  regional?: ServicePick[];
  /**
   * how many folder levels name a section of the catalog; what lies deeper
   * becomes a tag of the layer
   */
  folderLevels: number;
};

/** two folder levels make a readable heading */
const FOLDER_LEVELS = 2;

export const portals: PortalSource[] = [
  {
    id: "hamburg",
    tilesetCredit: "© Freie und Hansestadt Hamburg, LGV",
    portalUrl: "https://geoportal-hamburg.de/",
    published: {
      configUrl: "https://geoportal-hamburg.de/config.json",
      servicesUrl: "https://geodienste.hamburg.de/services-internet.json",
    },
    center: { longitude: 9.9926, latitude: 53.5505 },
    folderLevels: 1,
    tilesetTitles: {
      Gruenes_Hamburg_Altona: "Grünes Hamburg in 3D: Altona",
      Gruenes_Hamburg_Bergedorf: "Grünes Hamburg in 3D: Bergedorf",
      Gruenes_Hamburg_Eimsbuettel: "Grünes Hamburg in 3D: Eimsbüttel",
      "Gruenes_Hamburg_HH-Mitte": "Grünes Hamburg in 3D: Hamburg-Mitte",
      "Gruenes_Hamburg_HH-Nord": "Grünes Hamburg in 3D: Hamburg-Nord",
      Gruenes_Hamburg_Harburg: "Grünes Hamburg in 3D: Harburg",
      Gruenes_Hamburg_Wandsbek: "Grünes Hamburg in 3D: Wandsbek",
    },
  },
  {
    id: "solingen",
    portalUrl: "https://masterportal.solingen.de/portale/stadtplan/",
    published: {
      configUrl:
        "https://masterportal.solingen.de/portale/stadtplan/config.json",
      servicesUrl:
        "https://masterportal.solingen.de/resources/services-internet.json",
    },
    center: { longitude: 7.0843, latitude: 51.1772 },
    folderLevels: FOLDER_LEVELS,
    regional: nrwServices.map((pick) => ({
      ...pick,
      topic: `Land und Region: ${pick.topic}`,
    })),
  },
  {
    id: "freiburg",
    metadataCatalog: "https://geodaten.freiburg.de/geonetwork/srv/ger/csw",
    tilesetCredit: "Geodaten © Stadt Freiburg, geoportal.freiburg.de",
    portalUrl: "https://geoportal.freiburg.de/freigis/",
    published: {
      configUrl: "https://geoportal.freiburg.de/freigis/config.json",
      servicesUrl:
        "https://geoportal.freiburg.de/freigis/ressources/services-internet.json",
    },
    center: { longitude: 7.8493, latitude: 47.9964 },
    folderLevels: FOLDER_LEVELS,
  },
  {
    id: "bremen",
    tilesetCredit: "© Landesamt GeoInformation Bremen",
    portalUrl: "https://geoportal.bremen.de/geoportal/",
    published: {
      configUrl: "https://geoportal.bremen.de/geoportal/config.json",
      servicesUrl: "https://geoportal.bremen.de/resources/services.json",
    },
    center: { longitude: 8.8082, latitude: 53.0758 },
    // Bremerhaven
    otherCenters: [{ longitude: 8.5892, latitude: 53.559 }],
    folderLevels: FOLDER_LEVELS,
  },
  {
    id: "remscheid",
    portalUrl:
      "https://geoportal.remscheid.de/masterportal/portale/geo_explorer/",
    center: { longitude: 7.1855, latitude: 51.1823 },
    folderLevels: FOLDER_LEVELS,
    regional: nrwServices,
  },
];
