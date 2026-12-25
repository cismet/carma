import { cityBackground, germanTerrain } from "@carma-twin/city";
import { setGalleryTwin } from "../../shared/gallery-twin";
import { licence } from "../../shared/licences";
import { modelOf, suits } from "../../shared/models-3d";
import { boot } from "./boot";

const CREDIT = "© Landesamt GeoInformation Bremen";
const GEO = `${CREDIT}, ${licence.ccBy}`;
const model = modelOf("bremen");

const abk = (id: string, title: string, service: string, kind: string) => ({
  id,
  title,
  source: {
    type: "wms" as const,
    url: `https://geodienste.bremen.de/${service}?`,
    layers: `WMS ABK (${kind}) Stadt Bremen,WMS ABK (${kind}) Stadtgemeinde Bremerhaven`,
  },
  attribution: CREDIT,
  inhalt: `Kartendienst (WMS) der Amtlichen Basiskarte (ABK) für das Land Bremen. ${GEO}`,
  eignung:
    "Sie zeigt Grundstücke und Gebäude und passt zu Themen, bei denen es auf Flurstücke ankommt. Sie deckt Bremen und Bremerhaven ab.",
});

setGalleryTwin({
  id: "bremen",
  boot,
  city: "Bremen",
  accentColor: "#1a6fb0",
  portal: {
    name: "geoportal.bremen.de",
    url: "https://geoportal.bremen.de/geoportal/",
  },
  home: {
    place: "Rathaus Bremen",
    lngDeg: 8.808242,
    latDeg: 53.075848,
    altitude: 10.75,
  },
  terrain: germanTerrain({ id: "bremen", bounds: [7.9, 52.6, 9.7, 54] }),
  background: cityBackground({
    maps: [
      abk("abkfarbig", "Amtliche Basiskarte", "ABK_farbig", "farbig"),
      abk("abkgrau", "Amtliche Basiskarte grau", "ABK_sw", "SW"),
    ],
    aerials: [
      {
        id: "luftbild",
        title: "Luftbild 2025",
        source: {
          type: "wms",
          url: "https://geodienste.bremen.de/wms_dop_lb?",
          layers: "dop10_2025_HB,dop10_2025_BHV",
        },
        attribution: CREDIT,
        inhalt: `Kartendienst (WMS) mit digitalen Orthophotos von 2025 für Bremen und Bremerhaven. ${CREDIT}, CC BY`,
        eignung:
          "Es zeigt, wie es vor Ort aussieht. Bäume können Straßen und Wege verdecken.",
      },
    ],
    buildings3d: {
      title: "Gebäude 3D",
      options: [
        {
          styles: [
            model("3d-gebaeudemodell-lod2-bremen-401"),
            model("3d-gebaeudemodell-lod2-bremerhaven-402"),
          ],
          description3d: {
            inhalt: `3D-Gebäudemodelle LoD2 von Bremen und Bremerhaven. ${CREDIT}`,
            eignung: suits.lod2,
          },
        },
        {
          title: "Gebäude 3D mit roten Dächern",
          styles: [
            model("3d-gebaeudemodell-lod2-bremen-rote-daecher-400"),
            model("3d-gebaeudemodell-lod2-bremerhaven-rote-daecher-400-1"),
          ],
          description3d: {
            inhalt: `3D-Gebäudemodelle LoD2 von Bremen und Bremerhaven mit roten Dächern. ${CREDIT}`,
            eignung: suits.lod2,
          },
        },
      ],
    },
    aerial3d: {
      title: "Luftbild 3D",
      options: [
        {
          styles: [model("3d-gebaeudemodell-lod2-bremen-texturiert-400-7")],
          description3d: {
            inhalt: `Texturiertes 3D-Gebäudemodell LoD2 der Stadt Bremen auf dem Luftbild. ${CREDIT}`,
            eignung: suits.textured,
          },
        },
      ],
    },
  }),
  models3d:
    "In der 3D-Ansicht zeigt „Karte“ das Gebäudemodell von Bremen und Bremerhaven, wahlweise mit roten Dächern, und „Luftbild“ das Gebäudemodell der Stadt Bremen mit Fotos auf Wänden und Dächern. Weitere 3D-Modelle, zum Beispiel Bäume, Brücken und Windräder, stehen bei den Karteninhalten unter „Objekte“.",
  themes:
    "Die Themen stammen aus dem Themenbaum des Geoportals der Freien Hansestadt Bremen, zu der auch Bremerhaven gehört.",
  addressSource: "Freie Hansestadt Bremen, GeoInformation Bremen, CC BY.",
  exampleAddress: "Am Markt 21",
});
