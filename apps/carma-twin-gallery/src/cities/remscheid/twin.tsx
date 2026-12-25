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

setGalleryTwin({
  id: "remscheid",
  boot,
  city: "Remscheid",
  accentColor: "#0f766e",
  portal: {
    name: "geoportal.remscheid.de",
    url: "https://geoportal.remscheid.de/masterportal/portale/geo_explorer/",
  },
  home: {
    place: "Rathaus Remscheid",
    lngDeg: 7.185462,
    latDeg: 51.182317,
    altitude: 363.62,
  },
  ...nrwTerrain,
  background: cityBackground({
    maps: [nrwAbk],
    aerials: [nrwDop],
    buildings3d: { title: "Gebäude 3D", options: [germanBuildings3d] },
    aerial3d: { title: "3D-Mesh NRW", options: [nrwMesh3d] },
  }),
  models3d:
    "In der 3D-Ansicht zeigt „Karte“ das bundesweite Gebäudemodell und „Luftbild“ das 3D-Mesh des Landes Nordrhein-Westfalen.",
  themes:
    "Alle Karten stammen von Land, Bund und Region und decken Remscheid ab. Die eigenen Karten der Stadt fehlen, weil ihr Portal keinen automatischen Zugriff erlaubt.",
  addressSource: NRW_ADDRESS_SOURCE,
  terrainSource: NRW_TERRAIN_SOURCE,
  exampleAddress: "Theodor-Heuss-Platz 1",
});
