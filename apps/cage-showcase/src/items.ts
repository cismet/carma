import flug from "./assets/pm/flug.jpg";
import highlighting from "./assets/pm/highlighting.jpg";
import schatten from "./assets/pm/schatten.jpg";
import zeitreise from "./assets/pm/zeitreise.jpg";

/**
 * The caged items offered for release. One entry per section of the page.
 *
 * `effortDays` stays undefined until the effort is settled; the page then
 * shows "folgt". The licence is the one the item gets once it is freed.
 */

export type ItemStatus = "developing" | "caged" | "funding" | "freed";

export type Demo =
  | { kind: "live"; note: string }
  | { kind: "screenshots"; images: { src: string; caption: string }[] };

export type ShowcaseItem = {
  id: string;
  /** items of one family share a heading on the page and one nav entry */
  group?: string;
  title: string;
  /** one sentence under the title */
  lead: string;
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
    demo: { kind: "live", note: "Modellbaukasten im 3D-Viewer" },
    license: "MIT",
    status: "developing",
  },
  {
    id: "flow-2d",
    group: "Strömungspartikel",
    title: "Fließpartikel auf der Karte",
    lead: "Partikel zeigen Richtung und Geschwindigkeit des Wassers aus einer Starkregensimulation, flach in 2D und über dem einfachen 3D-Stadtmodell (LoD2).",
    path: "src/mapping-addons/FlowFieldParticles/createFlowLayer.ts",
    demo: { kind: "live", note: "Starkregenszenario auf einer MapLibre-Karte" },
    license: "MIT",
    effortDays: 10.5,
    funding: [{ by: "Stadt Wuppertal", days: 1.5 }],
    status: "caged",
  },
  {
    id: "flow-levels",
    group: "Strömungspartikel",
    title: "Partikel auf Ebenen",
    lead: "Die Partikel laufen auf einer oder mehreren Ebenen in fester Höhe über dem Gelände und bleiben in ihrer Ebene. Gebäude und Gelände davor verdecken sie.",
    path: "src/mapping-addons/FlowFieldParticles/createFlowSceneLayer.ts",
    demo: { kind: "live", note: "Strömung auf Ebenen über der 3D-Stadt" },
    license: "MIT",
    effortDays: 5.5,
    funding: [{ by: "Stadt Wuppertal", days: 4 }],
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
    demo: { kind: "live", note: "Abfließendes Wasser in der 3D-Stadt" },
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
    demo: { kind: "live", note: "3D-Stadt im Miniaturlook" },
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
      kind: "screenshots",
      images: [
        { src: flug, caption: "Flug" },
        { src: highlighting, caption: "Hervorhebung" },
        { src: schatten, caption: "Schatten" },
        { src: zeitreise, caption: "Zeitreise" },
      ],
    },
    license: "Namensnennung mit Plakette am physischen Modell",
    effortDays: 85,
    status: "caged",
  },
];
