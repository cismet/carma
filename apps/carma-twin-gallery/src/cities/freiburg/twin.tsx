import { cityBackground, germanTerrain } from "@carma-twin/city";
import { setGalleryTwin } from "../../shared/gallery-twin";
import { licence } from "../../shared/licences";
import { modelOf, suits } from "../../shared/models-3d";
import { boot } from "./boot";

const CREDIT = "Geodaten © Stadt Freiburg, geoportal.freiburg.de";
const TERMS = `${CREDIT}, ${licence.freiburg}`;
const model = modelOf("freiburg");

const stadtplan = (id: string, title: string, layers: string) => ({
  id,
  title,
  source: {
    type: "wms" as const,
    url: "https://geoportal.freiburg.de/wms/verma_stadtplan/verma_stadtplan?",
    layers,
  },
  attribution: CREDIT,
  inhalt: `Kartendienst (WMS) „Stadtplan Freiburg“ der Stadt Freiburg i. Br. ${TERMS}`,
  eignung: "Der Stadtplan der Stadt mit Straßennamen und Gebäuden.",
});

const ortho = (id: string, title: string, layers: string, taken: string) => ({
  id,
  title,
  source: {
    type: "wms" as const,
    url: "https://geoportal.freiburg.de/wms/verma_ortho/verma_ortho?",
    layers,
  },
  attribution: "Datengrundlage: Stadt Freiburg, www.freiburg.de",
  inhalt: `Kartendienst (WMS) mit Orthobildern der Stadt Freiburg i. Br., aufgenommen im ${taken}. Datengrundlage: Stadt Freiburg, www.freiburg.de, ${licence.by}`,
  eignung:
    "Es zeigt, wie es vor Ort aussieht. Bäume können Straßen und Wege verdecken.",
});

setGalleryTwin({
  id: "freiburg",
  boot,
  city: "Freiburg",
  accentColor: "#a3123a",
  portal: {
    name: "geoportal.freiburg.de",
    url: "https://geoportal.freiburg.de/freigis/",
  },
  home: {
    place: "Rathaus Freiburg",
    lngDeg: 7.84929,
    latDeg: 47.996424,
    altitude: 276.25,
  },
  terrain: germanTerrain({ id: "freiburg", bounds: [7, 47.5, 8.7, 48.6] }),
  background: cityBackground({
    maps: [
      stadtplan("stadtplan", "Stadtplan Freiburg", "stadtplan"),
      stadtplan("stadtplangrau", "Stadtplan Freiburg grau", "stadtplan_sw"),
      {
        id: "stadtkarte",
        title: "Stadtkarte Freiburg",
        source: {
          type: "wms",
          url: "https://geoportal.freiburg.de/wms/verma_alkis/alkis_kora?",
          layers: "stadtkarte_farbig",
        },
        // further out its outlines run into one black area
        fromZoom: 15.5,
        attribution: CREDIT,
        inhalt: `Kartendienst (WMS) „Stadtkarte“ der Stadt Freiburg i. Br. ${TERMS}`,
        eignung:
          "Sie zeigt Grundstücke und Gebäude und passt zu Themen, bei denen es auf Flurstücke ankommt. Weiter herausgezoomt erscheint die graue Karte von basemap.de.",
      },
    ],
    aerials: [
      ortho("luftbild", "Frühjahr 2025", "ortho", "Frühjahr 2025"),
      ortho(
        "luftbild2024",
        "Frühjahr 2024",
        "ortho2024_fruehjahr",
        "Frühjahr 2024"
      ),
      ortho("luftbild2021", "Sommer 2021", "ortho2021_sommer", "Sommer 2021"),
    ],
    buildings3d: {
      title: "Gebäude 3D",
      options: [
        {
          styles: [
            model("untexturierte-gebaeude-lod2-buildings-3d-nt"),
            model("untexturierte-gebaeude-umland-lod2-buildings-3d-nt-erw"),
            model("bruecken-3d-bruecken-3d"),
          ],
          description3d: {
            inhalt: `3D-Gebäudemodell LoD2 von Freiburg und Umland, dazu die Brücken. ${TERMS}`,
            eignung: suits.lod2,
          },
        },
        {
          title: "Gebäude 3D mit Fotos",
          styles: [model("texturierte-gebaeude-lod2-buildings-3d")],
          description3d: {
            inhalt: `Texturiertes 3D-Gebäudemodell LoD2 von Freiburg. ${TERMS}`,
            eignung: suits.textured,
          },
        },
      ],
    },
    aerial3d: {
      title: "3D-Mesh 2025",
      options: [
        {
          styles: [
            model("digitales-oberflaechenmodell-2025-texturiert-dsm-tex-2025"),
          ],
          coversBase: true,
          description3d: {
            inhalt: `Digitales Oberflächenmodell 2025, texturiert. ${TERMS}`,
            eignung: suits.mesh,
          },
        },
      ],
    },
  }),
  models3d:
    "In der 3D-Ansicht zeigt „Karte“ das Gebäudemodell der Stadt, wahlweise mit Fotos auf Wänden und Dächern, und „Luftbild“ das Oberflächenmodell von 2025. Das Baukörpermodell Dietenbach steht bei den Karteninhalten unter „Objekte“.",
  themes:
    "Die Themen stammen aus dem Themenbaum von FreiGIS, dem Kartenportal der Stadt Freiburg i. Br.",
  addressSource:
    "Datengrundlage: Stadt Freiburg, www.freiburg.de, Datenlizenz Deutschland – Namensnennung – Version 2.0.",
  exampleAddress: "Rathausplatz 2",
});
