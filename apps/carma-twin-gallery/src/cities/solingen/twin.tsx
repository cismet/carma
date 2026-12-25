import { cityBackground, germanBuildings3d, nrwMesh3d } from "@carma-twin/city";
import { setGalleryTwin } from "../../shared/gallery-twin";
import {
  NRW_ADDRESS_SOURCE,
  NRW_TERRAIN_SOURCE,
  nrwAbk,
  nrwDop,
  nrwTerrain,
} from "../../shared/nrw";
import { boot } from "./boot";

const CREDIT = "© Klingenstadt Solingen";

setGalleryTwin({
  id: "solingen",
  boot,
  city: "Solingen",
  accentColor: "#004f9f",
  portal: {
    name: "masterportal.solingen.de",
    url: "https://masterportal.solingen.de/portale/stadtplan/",
  },
  home: {
    place: "Rathaus Solingen",
    lngDeg: 7.084321,
    latDeg: 51.177186,
    altitude: 223.12,
  },
  ...nrwTerrain,
  background: cityBackground({
    maps: [
      {
        id: "stadtkarte",
        title: "Amtliche Stadtkarte",
        source: {
          type: "wms",
          url: "https://gdi-ows1.solingen.de/geoserver/karten/ows?",
          layers: "Amtliche_Stadtkarte",
        },
        attribution: CREDIT,
        inhalt: `Kartendienst (WMS) „Karten Klingenstadt Solingen“. ${CREDIT}, Stadtdienst Vermessung und Kataster`,
        eignung: "Die amtliche Karte der Stadt. Sie endet an der Stadtgrenze.",
      },
      nrwAbk,
    ],
    aerials: [
      nrwDop,
      {
        id: "luftbildkarte",
        title: "Luftbildkarte 2023",
        source: {
          type: "wms",
          url: "https://gdi-ows1.solingen.de/geoserver/gmw/wms?",
          layers: "Luftbildkarte_2023",
        },
        below: nrwDop.id,
        attribution: CREDIT,
        inhalt: `Kartendienst (WMS) mit Rasterdaten der Klingenstadt Solingen, Luftbildkarte von 2023. ${CREDIT}`,
        eignung:
          "Das Luftbild der Stadt. Es endet an der Stadtgrenze und lädt langsamer als das Luftbild des Landes.",
      },
    ],
    buildings3d: { title: "Gebäude 3D", options: [germanBuildings3d] },
    aerial3d: { title: "3D-Mesh NRW", options: [nrwMesh3d] },
  }),
  models3d:
    "In der 3D-Ansicht zeigt „Karte“ das bundesweite Gebäudemodell und „Luftbild“ das 3D-Mesh des Landes Nordrhein-Westfalen.",
  themes:
    "Die Themen der Stadt stammen aus dem Stadtplan der Klingenstadt Solingen. Dazu kommen Karten von Land, Bund und Region, die Solingen abdecken. Sie stehen in den Abschnitten „Land und Region“.",
  addressSource: NRW_ADDRESS_SOURCE,
  terrainSource: NRW_TERRAIN_SOURCE,
  exampleAddress: "Walter-Scheel-Platz 1",
});
