import treibgutMesh from "./assets/flow/treibgut-mesh.webp";
import flug from "./assets/pm/flug.jpg";
import highlighting from "./assets/pm/highlighting.jpg";
import schatten from "./assets/pm/schatten.jpg";
import studioArbeitslicht from "./assets/pm/studio-arbeitslicht.webp";
import studioEinrichten from "./assets/pm/studio-einrichten.webp";
import studioKalibrieren from "./assets/pm/studio-kalibrieren.webp";
import studioLive from "./assets/pm/studio-live.webp";
import studioPruefen from "./assets/pm/studio-pruefen.webp";
import zeitreise from "./assets/pm/zeitreise.jpg";
import giebelBaustelle from "./assets/plan/giebel-baustelle.webp";
import giebelParkplatz from "./assets/plan/giebel-parkplatz.webp";
import giebelSpielplatz from "./assets/plan/giebel-spielplatz.webp";
import l4Baustelle from "./assets/plan/l4-baustelle.webp";
import l4Parkplatz from "./assets/plan/l4-parkplatz.webp";
import l4Spielplatz from "./assets/plan/l4-spielplatz.webp";

/**
 * The caged items offered for release. One entry per section of the page.
 *
 * `effortDays` stays undefined until the effort is settled; the page then
 * shows "folgt". The licence is the one the item gets once it is freed.
 */

export type ItemStatus = "developing" | "caged" | "funding" | "freed";

export type Slide =
  | { kind: "image"; src: string; caption: string }
  /** a video loads only once its slide is shown */
  | { kind: "video"; src: string; caption: string };

export type Demo =
  | { kind: "live"; note: string }
  | { kind: "screenshots"; images: { src: string; caption: string }[] }
  /** one 16:9 frame, a slide at a time */
  | { kind: "carousel"; slides: Slide[] }
  /**
   * one moving picture, whole, in a 16:9 frame: an animated image, or with
   * `video` a muted looping video that plays while it is in view
   */
  | { kind: "clip"; src: string; caption: string; video?: boolean };

export type ShowcaseItem = {
  id: string;
  /** items of one family share a heading on the page and one nav entry */
  group?: string;
  title: string;
  /** one sentence under the title */
  lead: string;
  /** paragraphs under the demo; undefined shows "Beschreibung folgt" */
  description?: string[];
  /** where the code sits in cage, for the facts block */
  path: string;
  demo: Demo;
  license: string;
  /** person-days, 8 h each; undefined until the figure is settled */
  effortDays?: number;
  /**
   * shares already paid under the framework agreement, in person-days;
   * the open rest is effortDays minus their sum
   */
  funding?: { by: string; days: number }[];
  status: ItemStatus;
};

export const statusLabel: Record<ItemStatus, string> = {
  developing: "in Entwicklung, noch nicht zu befreien",
  caged: "geschlossen",
  funding: "Finanzierung läuft",
  freed: "freigegeben, Teil von carma",
};

export const items: ShowcaseItem[] = [
  {
    id: "carma-plan",
    title: "carmaPlan",
    lead: "Low-Poly-3D-Modelle für Planungsszenarien in der Karte: Camping, Baustelle, Spielplatz, Straße, Grün, Menschen und Fahrzeuge.",
    path: "src/mapping-addons/CarmaPlan",
    demo: {
      kind: "carousel",
      slides: [
        { kind: "image", src: l4Baustelle, caption: "Fläche L4: Baustelle" },
        { kind: "image", src: l4Parkplatz, caption: "Fläche L4: Parkplatz" },
        { kind: "image", src: l4Spielplatz, caption: "Fläche L4: Spielplatz" },
        {
          kind: "image",
          src: giebelBaustelle,
          caption: "Beispiel Giebel: Baustelle",
        },
        {
          kind: "image",
          src: giebelParkplatz,
          caption: "Beispiel Giebel: Parkplatz",
        },
        {
          kind: "image",
          src: giebelSpielplatz,
          caption: "Beispiel Giebel: Spielplatz",
        },
        {
          kind: "video",
          src: "https://assets.cismet.de/cache/carmaplan-camping-tour-720p.mp4",
          caption:
            "Campingplatz in Tholey: Rundflug vom Ankommen bis in die Nacht",
        },
      ],
    },
    license: "MIT",
    status: "developing",
  },
  {
    id: "flow-2d",
    group: "Strömungspartikel",
    title: "Fließpartikel auf der Karte",
    lead: "Partikel zeigen Richtung und Geschwindigkeit des Wassers aus einer Starkregensimulation: flach über der Karte oder in der 3D-Ansicht auf einer oder mehreren Ebenen in fester Höhe über dem Gelände.",
    description: [
      "Das Modul ist die Portierung der Fließpartikel aus der bisherigen Starkregengefahrenkarte, die auf Leaflet lief, auf MapLibre GL. MapLibre ist die Kartenbibliothek, auf der carma heute aufbaut.",
      "Grundlage sind die u- und v-Komponenten der Fließgeschwindigkeit aus der Simulation, als GeoTIFF vom Rasterdienst des Szenarios. Geladen wird nur der sichtbare Ausschnitt. Für ein festes Gebiet lässt sich das Raster vorab laden, dann braucht es beim Verschieben keine weitere Anfrage.",
      "Gezeichnet wird wie im Original auf einer eigenen Zeichenfläche über der Karte: Jedes Bild lässt die vorhandenen Spuren etwas verblassen und setzt je Partikel ein kurzes Stück Linie an. So entstehen die dünnen, auslaufenden Striche. Anzahl, Tempo und Strichstärke richten sich nach der Zoomstufe, bis zu 40.000 Partikel gleichzeitig. Wird die Hintergrundkarte gewechselt, läuft die Animation unverändert weiter.",
      "Neu gegenüber der Leaflet-Fassung: Die Partikel laufen weiter, während die Karte verschoben, gezoomt, gedreht oder geneigt wird. Die Umrechnung vom Boden auf den Bildschirm ist eine projektive Abbildung, die einmal je Kamerastellung bestimmt wird. Pro Partikel kostet das neun Multiplikationen und eine Division.",
      "In der geneigten 3D-Ansicht verschwinden die Partikel hinter Gebäuden (LoD2), Bäumen und 3D-Tiles. Dazu liest das Modul den Tiefenpuffer der Karte aus, ein eigenes Gebäudemodell braucht es nicht. Das gilt für jedes 3D-Objekt, das MapLibre zeichnet, und setzt WebGL2 voraus.",
      "Dasselbe Modul kann die Partikel auch in die 3D-Szene der Karte zeichnen statt auf die Fläche darüber. Sie laufen dann in einer festen Höhe über dem Gelände, auf Wunsch auf mehreren Ebenen übereinander, und alles, was davor steht, verdeckt sie pixelgenau. Jede Ebene zeigt dasselbe Strömungsfeld; eigene Daten je Höhe braucht es nicht. Dafür zeichnet MapLibre die Karte bei jedem Partikelbild neu. Ohne WebGL2 fällt das Modul auf die flache Zeichnung zurück.",
    ],
    path: "src/mapping-addons/FlowFieldParticles/createFlowLayer.ts",
    demo: { kind: "live", note: "Starkregenszenario auf einer MapLibre-Karte" },
    license: "MIT",
    effortDays: 16,
    funding: [{ by: "Stadt Wuppertal", days: 5.5 }],
    status: "caged",
  },
  {
    id: "flow-volume",
    group: "Strömungspartikel",
    title: "Freie 3D-Partikel",
    lead: "Die Partikel bewegen sich frei durch ein räumliches Windfeld, seitlich ebenso wie auf und ab.",
    path: "src/mapping-addons/FlowFieldParticles/createFlowVolumeLayer.ts",
    demo: { kind: "live", note: "Windfeld als Volumen über der Stadt" },
    license: "MIT",
    effortDays: 7.5,
    funding: [{ by: "Stadt Wuppertal", days: 4 }],
    status: "caged",
  },
  {
    id: "flow-debris",
    group: "Strömungspartikel",
    title: "Treibgut auf dem Abfluss",
    lead: "Schaum, Treibgut, Blätter, Luftblasen und Ölschlieren treiben auf dem abfließenden Regenwasser und werden um Hindernisse wie Autos herumgetragen.",
    path: "noch nicht in cage (carma, Zweig runoff-water-3d)",
    demo: {
      kind: "clip",
      src: treibgutMesh,
      caption:
        "Treibgut auf dem Abfluss im fotorealistischen Mesh, erster Stand vom 6. Dezember 2026",
    },
    license: "MIT",
    effortDays: 10.5,
    status: "caged",
  },
  {
    id: "wms-blend",
    title: "WMS-Überblendung",
    lead: "Die Zeitschritte einer WMS-Zeitreihe gehen weich ineinander über, auch zwischen zwei gelieferten Bildern.",
    path: "src/mapping-addons/WmsBlend",
    demo: { kind: "live", note: "Zeitreihe mit Zeitschieber" },
    license: "MIT",
    effortDays: 4.5,
    status: "caged",
  },
  {
    id: "tilt-shift",
    title: "Tilt-Shift-Miniatur",
    lead: "Die 3D-Stadt wirkt wie ein Modell: Oben und unten im Bild wird sie unscharf, wie auf einem Foto mit Tilt-Shift-Objektiv.",
    path: "noch nicht in cage (carma, Zweig tilt-shift-miniature)",
    demo: {
      kind: "clip",
      video: true,
      src: "https://assets.cismet.de/cache/tiltshift-orbit-720p.mp4",
      caption:
        "Einmal um das Rathaus in Wuppertal-Barmen, im fotorealistischen 3D-Mesh",
    },
    license: "MIT",
    effortDays: 2.5,
    status: "caged",
  },
  {
    id: "carma-pm",
    title: "carmaPM",
    lead: "Projektionsstudio für Stadtmodelle: Kartenebenen werden auf ein physisches Modell projiziert und vom Smartphone aus gesteuert.",
    path: "apps/carmaPM",
    demo: {
      kind: "carousel",
      slides: [
        { kind: "image", src: flug, caption: "Flug" },
        { kind: "image", src: highlighting, caption: "Hervorhebung" },
        { kind: "image", src: schatten, caption: "Schatten" },
        { kind: "image", src: zeitreise, caption: "Zeitreise" },
        {
          kind: "image",
          src: studioEinrichten,
          caption:
            "Studio, Schritt 1: Zwilling, Kartenquelle und Projektor einrichten",
        },
        {
          kind: "image",
          src: studioArbeitslicht,
          caption:
            "Schritt 2: Weißes Licht zum Ausrichten und Scharfstellen des Projektors",
        },
        {
          kind: "image",
          src: studioKalibrieren,
          caption:
            "Schritt 3: Passpunkte am Modell mit dem Fadenkreuz anfahren",
        },
        {
          kind: "image",
          src: studioPruefen,
          caption:
            "Schritt 4: Die Kanten des Zwillings liegen zur Kontrolle auf dem Modell",
        },
        {
          kind: "image",
          src: studioLive,
          caption:
            "Schritt 5: Die Karte auf dem Modell des Wuppertaler Zoos, Maßstab 1:2000",
        },
      ],
    },
    license: "Namensnennung mit Plakette am physischen Modell",
    effortDays: 85,
    status: "caged",
  },
];
