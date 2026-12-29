import { fachzwillingBranding } from "@carma-collab/wuppertal/fachzwilling";

import type { FachzwillingRoute } from "@carma-twin/app/constants/fachzwillinge";
import { WUPPERTAL_HOME_VIEW } from "../view";

const gesundheitItemIds = [
  "wuppPOI:poi_krankenhaeuser",
  "wuppInfra:apotheken",
  "wuppUmwelt:no2",
  "wuppUmwelt:umweltzonen",
  "wuppUmwelt:lugi2000",
  "wuppUmwelt:lugi1987",
  "wuppTopicMaps_luftMess",
  "wuppUmwelt:Klimafunktion",
  "wuppUmwelt:Planhinweise",
  "wuppUmwelt:hitzeinseln_ist",
  "wuppUmwelt:Hitze-2050",
  "wuppUmwelt:Frischluftschneisen",
  "wuppUmwelt:Freiflaechen",
  "wuppTopicMaps_hitze",
  "wuppTopicMaps_trinkwasserbrunnen",
  "wuppUmwelt:laerm2022:STR_RAST_DEN",
  "wuppUmwelt:laerm2022:STR_RAST_NGT",
  "wuppUmwelt:laerm2022:SCS_RAST_DEN",
  "wuppUmwelt:laerm2022:SCS_RAST_NGT",
  "wuppUmwelt:laerm:LDEN_BAHN_4",
  "wuppUmwelt:laerm:LNIGHT_BAHN_4",
  "wuppUmwelt:laerm2022:IND_RAST_DEN",
  "wuppUmwelt:laerm2022:IND_RAST_NGT",
  "wuppPOI:poi_schwimmbaeder",
  "wuppPOI:poi_sporthallen",
  "wuppPOI:poi_freizeitsportangebote",
  "wuppTopicMaps_baeder",
];

export const gesundheitFachzwilling: FachzwillingRoute = {
  path: "gesundheit",
  ...fachzwillingBranding.gesundheit,
  siteTitle: "DZ Gesundheit",
  availability: {
    deployments: ["localDev", "dev", "pr"],
  },
  thumbnail:
    "https://geo.wuppertal.de/geoportal/geoportal_vorschau/poi_poi_krankenhaeuser.png",
  description:
    "Beschreibung: Der Fachzwilling Gesundheit bündelt die Karteninhalte des Geoportals zu den Themen Gesundheitsversorgung, Umwelt- und Klimabelastung, Lärm sowie Sport und Erholung.",
  filters: [{ field: "id", values: gesundheitItemIds }],
  addons: [
    "nearestFeature",
    {
      addon: "nearestFeatureApotheken",
      config: {
        id: "apothekenNotdienst",
        label: "Apotheken mit Notdienst",
        where: ({ heute }) => heute === true,
      },
    },
    "originSearch",
    "routeModePicker",
    "routing",
    { kind: "cameraRestriction", config: { mode: "unlessNavigating" } },
    {
      kind: "locationSimulator",
      config: {
        position: [WUPPERTAL_HOME_VIEW.lng, WUPPERTAL_HOME_VIEW.lat],
        speedMetersPerSecond: 8,
      },
    },
    // dev only: fixed routes to test the navigation on, picked from a
    // dropdown; puts the pretend user at the start and offers "Starten"
    "routeScenarios",
    // a long press (or right-click) on the map offers a route from the
    // user's position to that point
    "routeToPoint",
  ],
  perspectives: [
    {
      id: "versorgung",
      title: "Gesundheitsversorgung",
      workflows: [
        {
          id: "einrichtungen",
          title: "Gesundheitseinrichtungen",
          description:
            "Inhalt: Krankenhäuser und Apotheken im Wuppertaler Stadtgebiet, " +
            "zusammengefasst als eine Layer-Gruppe. " +
            "Sichtbarkeit: öffentlich. " +
            "Nutzung: Zur Übersicht über die Gesundheitsversorgung im " +
            "Stadtgebiet.",
          thumbnail:
            "https://geo.wuppertal.de/geoportal/geoportal_vorschau/infra_apotheken.png",
          layers: ["wuppPOI:poi_krankenhaeuser", "wuppInfra:apotheken"],
          tools: [
            "layerVisibility",
            // the workflow shape of the arrow-key navigation: scoped to the two
            // layers of this group, toggled from the group's own button. Same
            // config object as the global declaration in the Boden Fachzwilling.
            {
              addon: "featureKeyboardNav",
              config: {
                sharpness: 0.5,
                crossLayer: "prefer-current",
                explain: "brief",
              },
            },
          ],
          metaDataText:
            "Die Gruppe bündelt die Datensätze Krankenhäuser (wuppPOI) und " +
            "Apotheken (wuppInfra) aus dem Geoportal Wuppertal.",
        },
        {
          id: "freizeit",
          title: "Freizeitangebote",
          thumbnail:
            "https://geo.wuppertal.de/geoportal/geoportal_vorschau/poi_poi_freizeitsportangebote.png",
          description:
            "Inhalt: Freizeitsportangebote, Sporthallen und Schwimmbäder, " +
            "zusammengefasst als eine Layer-Gruppe. " +
            "Sichtbarkeit: öffentlich. " +
            "Nutzung: Zur Übersicht über Sport- und Erholungsangebote im " +
            "Stadtgebiet.",
          layers: [
            "wuppPOI:poi_freizeitsportangebote",
            "wuppPOI:poi_sporthallen",
            "wuppPOI:poi_schwimmbaeder",
          ],
          tools: ["layerVisibility"],
        },
      ],
    },
  ],
};
