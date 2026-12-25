import type {
  Description3d,
  Libre3dOption,
} from "../../app/config/geoportalBackground";
import germanyLod2StyleUrl from "./germany-lod2.style.json?url&no-inline";

/*
 * The 3D models a city has without publishing any of its own.
 */

/**
 * The buildings of all of Germany by the federal agency BKG, heights on the
 * states' terrain model. The service is in beta: free of charge for tests and
 * in applications, with attribution, but not to be stored.
 */
export const germanBuildings3d = {
  styles: [germanyLod2StyleUrl],
  description3d: {
    inhalt:
      "3D-Gebäudemodell der Länder für ganz Deutschland, bereitgestellt vom Bundesamt für Kartographie und Geodäsie (BKG) als Dienst basemap.de 3D. Der Dienst ist in der Betaphase. © GeoBasis-DE / BKG",
    eignung:
      "Die Gebäude haben einfache Formen mit standardisierten Dächern (Level of Detail 2). Man erkennt Höhe, Lage und Dachform, aber keine Fassaden.",
  } satisfies Description3d,
} satisfies Partial<Libre3dOption>;

/**
 * The mesh of all of North Rhine-Westphalia, read from the state's I3S
 * service.
 */
export const nrwMesh3d = {
  styles: ["https://tiles.cismet.de/nrw_mesh3d/style.json"],
  coversBase: true,
  description3d: {
    inhalt:
      "3D-Mesh NRW von Geobasis NRW, berechnet aus den Luftbildern der landesweiten Bildflüge und direkt aus dem I3S-Dienst des Landes geladen. Die Bilder stammen je nach Gebiet aus den Jahren 2022 bis 2025. © Geobasis NRW, Datenlizenz Deutschland – Zero – Version 2.0",
    eignung:
      "Gelände, Gebäude und Bäume sind eine zusammenhängende Oberfläche mit aufgelegten Fotos. So findet man sich schnell zurecht. Einzelne Gebäude lassen sich nicht anklicken, und unter Brücken oder Bäumen kann die Oberfläche Fehler haben.",
  } satisfies Description3d,
} satisfies Partial<Libre3dOption>;
