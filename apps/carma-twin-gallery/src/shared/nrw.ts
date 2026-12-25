import type { CityBaseMap } from "@carma-twin/city";
import {
  NRW_DGM1_DHHN2016_TERRARIUM_TERRAIN,
  NRW_DOM1_DHHN2016_TERRARIUM_TERRAIN,
} from "@carma-commons/resources";
import { licence } from "./licences";

/*
 * What the state of North Rhine-Westphalia and the Ruhr region publish for
 * every town in their area.
 */

const NRW = `© Geobasis NRW, ${licence.zero}`;

export const nrwTerrain = {
  terrain: NRW_DGM1_DHHN2016_TERRARIUM_TERRAIN,
  surfaceTerrain: NRW_DOM1_DHHN2016_TERRARIUM_TERRAIN,
};

export const NRW_TERRAIN_SOURCE =
  "Geobasis NRW, digitales Geländemodell mit 1 m Auflösung, Datenlizenz Deutschland – Zero – Version 2.0.";

export const NRW_ADDRESS_SOURCE =
  "Geobasis NRW, Gebäudereferenzen, Datenlizenz Deutschland – Zero – Version 2.0.";

export const nrwAbk: CityBaseMap = {
  id: "abk",
  title: "Amtliche Basiskarte",
  source: {
    type: "wms",
    url: "https://www.wms.nrw.de/geobasis/wms_nw_abk?",
    layers: "nw_abk_col",
  },
  // the service draws nothing further out
  fromZoom: 15,
  attribution: "© Geobasis NRW",
  inhalt: `Kartendienst (WMS) des Landes Nordrhein-Westfalen. Die Amtliche Basiskarte wird aus dem Liegenschaftskataster (ALKIS) abgeleitet. ${NRW}`,
  eignung:
    "Sie zeigt Grundstücke und Gebäude und passt zu Themen, bei denen es auf Flurstücke ankommt. Gemacht ist sie für den Maßstab 1 : 5 000; weiter herausgezoomt erscheint die graue Karte von basemap.de.",
};

export const nrwDop: CityBaseMap = {
  id: "luftbildnrw",
  title: "Luftbild NRW",
  source: {
    type: "wms",
    url: "https://www.wms.nrw.de/geobasis/wms_nw_dop?",
    layers: "nw_dop_rgb",
  },
  attribution: "© Geobasis NRW",
  inhalt: `Kartendienst (WMS) des Landes Nordrhein-Westfalen mit digitalen Orthophotos. Die Bodenauflösung ist 10 cm, das Land erneuert die Bilder alle zwei Jahre. ${NRW}`,
  eignung:
    "Es zeigt, wie es vor Ort aussieht. Bäume können Straßen und Wege verdecken.",
};
