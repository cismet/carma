import aiFrage from "./assets/ai/frage.webp";
import aiWahlEbene from "./assets/ai/wahl-ebene.webp";
import arenaDiff from "./assets/arena/arena-diff.webp";
import arenaStyles from "./assets/arena/arena-styles.webp";
import treibgutMesh from "./assets/flow/treibgut-mesh.webp";
import flug from "./assets/pm/flug.jpg";
import highlighting from "./assets/pm/highlighting.jpg";
import nrwMeshWuppertal from "./assets/i3s/nrw-mesh-wuppertal.webp";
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
import { t } from "./i18n";

/**
 * The caged items offered for release. One entry per section of the page.
 *
 * `effortDays` stays undefined until the effort is settled; the page then
 * shows "folgt". The licence is the one the item gets once it is freed.
 *
 * Texts come in both languages through `t(de, en)`; the page speaks one of
 * them (see `i18n.ts`).
 */

export type ItemStatus =
  | "developing"
  | "caged"
  | "funding"
  | "freed"
  /** a tool cismet works with, not offered for release */
  | "inUse";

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
  /**
   * items of one family share a heading on the page and one nav entry. The
   * German name is the key in both languages, so the group's anchor is the
   * same on both pages; `groupLabel` gives the name to show.
   */
  group?: string;
  title: string;
  /** one sentence under the title */
  lead: string;
  /** paragraphs under the demo; undefined shows "Beschreibung folgt" */
  description?: string[];
  /** where the code sits in cage, for the facts block */
  path?: string;
  /** undefined: no demo block */
  demo?: Demo;
  license: string;
  /** footnote to the licence, shown under the facts with an asterisk */
  licenseNote?: string;
  /**
   * person-days, 8 h each; undefined until the figure is settled. For an item
   * still `developing` or `inUse` it is a lower bound and shows as "> n".
   */
  effortDays?: number;
  /**
   * shares already paid under the framework agreement, in person-days;
   * the open rest is effortDays minus their sum
   */
  funding?: { by: string; days: number }[];
  /**
   * a freed item: who paid for its release, named in the stamp over the
   * demo ("durch …"), and the thank-you text shown under the demo
   */
  acknowledgement?: { stamp: string; text: string };
  status: ItemStatus;
};

export const statusLabel: Record<ItemStatus, string> = {
  developing: t(
    "in Entwicklung, noch nicht zu befreien",
    "in development, cannot be set free yet"
  ),
  caged: t("im cage", "in the cage"),
  funding: t(
    "teilfinanziert, noch im cage",
    "partly funded, still in the cage"
  ),
  freed: t("freigegeben, Teil von carma", "set free, part of carma"),
  inUse: t("bei cismet im Einsatz", "in use at cismet"),
};

const groupNames: Record<string, string> = {
  Strömungspartikel: t("Strömungspartikel", "Flow particles"),
  Agenten: t("Agenten", "Agents"),
};

/** the name of a group in the page's language */
export const groupLabel = (group: string) => groupNames[group] ?? group;

/** a funder's name; a project name, the same in both languages */
const DZW = "DigiTal Zwilling Wuppertal";

export const items: ShowcaseItem[] = [
  {
    id: "carma-plan",
    title: "carmaPlan",
    lead: t(
      "Low-Poly-3D-Modelle für Planungsszenarien in der Karte: Camping, Baustelle, Spielplatz, Straße, Grün, Menschen und Fahrzeuge.",
      "Low-poly 3D models for planning scenarios on the map: camping, construction site, playground, street, greenery, people and vehicles."
    ),
    description: t(
      [
        "carmaPlan zeigt geplante Vorhaben als 3D-Szene in der Karte, bevor etwas gebaut wird: eine Baustelle, einen Parkplatz, einen Spielplatz oder einen Campingplatz. Grundlage ist ein Plandokument je Fläche. Es enthält den Umriss der Fläche, ihre Zufahrten, auf Wunsch ein Planbild, die Geländeformen und beliebig viele Szenarien. Ein Szenario ist eine Liste platzierter Objekte. Alle Szenarien eines Dokuments stehen auf demselben Gelände und lassen sich direkt vergleichen.",
        "Die Objekte stammen aus einem wachsenden Katalog mit derzeit 55 Modellen in sieben Gruppen: Menschen und Tiere, Fahrzeuge, Stadtmobiliar, Grün, Baustelle, Spielplatz und Camping. Modelldateien gibt es keine, three.js erzeugt jedes Modell aus Programmcode, im Low-Poly-Stil und in echtem Maßstab. Farbe, Haltung oder Variante lassen sich je Objekt einstellen. Licht und Sonnenschatten sind eingerechnet, ein ganzes Szenario wird mit einem einzigen Zeichenaufruf dargestellt.",
        "Das Gelände kommt aus dem DGM1, dem digitalen Geländemodell von NRW mit einem Meter Raster. Innerhalb der Fläche wird das 3D-Mesh ausgeschnitten und durch den geplanten Boden ersetzt. Ebenen mit Böschung, Rampen, Höhenlinien und Höhenpunkte formen ihn, Sperrflächen halten Objekte fern.",
        "Ein Szenario entsteht im Editor in sechs Schritten, von der Fläche über Gelände, Plan und Formen bis zu den Objekten. Aus einer Beschreibung in Worten stellt die Anwendung einen Auftrag für einen KI-Chat zusammen. Dessen Antwort wird übernommen und geprüft: Objekte außerhalb der Fläche oder in einer Sperrfläche fallen weg. Danach lassen sich die Objekte von Hand verschieben, drehen und ergänzen.",
        "Vorläufer war ein Modell für einen Campingplatz in Tholey: 48 Stellplätze auf fünf Terrassen an einem Hang von 2,5 Hektar, mit Tageszeiten bis zur Lagerfeuernacht und dem Rundflug, den das Video zeigt. carmaPlan ist noch in Entwicklung, die Modelle sind Entwürfe.",
        "Weil das Projekt noch nicht abgeschlossen ist, bewirkt eine Beteiligung an den Entwicklungskosten hier noch keinen Lizenzwechsel. Beim Aufwand steht deshalb ein „>“. Teilbeträge können trotzdem gerne schon beigesteuert werden.",
      ],
      [
        "carmaPlan shows planned projects as a 3D scene on the map before anything is built: a construction site, a car park, a playground or a campsite. It starts from one plan document per site. The document holds the outline of the site, its access points, a plan image if wanted, the shape of the ground and any number of scenarios. A scenario is a list of placed objects. All scenarios of a document stand on the same ground and can be compared directly.",
        "The objects come from a growing catalogue, currently 55 models in seven groups: people and animals, vehicles, street furniture, greenery, construction site, playground and camping. There are no model files: three.js builds every model from program code, in low-poly style and at true scale. Colour, pose or variant can be set per object. Light and sun shadows are included, and a whole scenario is drawn with a single draw call.",
        "The ground comes from the DGM1, the digital terrain model of North Rhine-Westphalia on a one-metre grid. Inside the site the 3D mesh is cut out and replaced by the planned ground. Levels with embankments, ramps, contour lines and spot heights shape it, and exclusion zones keep objects away.",
        "A scenario is built in the editor in six steps, from the site through ground, plan and shapes to the objects. From a description in words the application puts together a prompt for an AI chat. Its answer is taken over and checked: objects outside the site or inside an exclusion zone are dropped. After that the objects can be moved, turned and added by hand.",
        "The forerunner was a model of a campsite in Tholey: 48 pitches on five terraces on a slope of 2.5 hectares, with times of day up to the campfire night and the flight around it that the video shows. carmaPlan is still in development; the models are drafts.",
        "Because the project is not finished yet, a contribution to the development cost does not change the licence yet. That is why the effort shows a “>”. Partial amounts are still welcome now.",
      ]
    ),
    path: "src/mapping-addons/CarmaPlan",
    demo: {
      kind: "carousel",
      slides: [
        {
          kind: "image",
          src: l4Baustelle,
          caption: t("Fläche L4: Baustelle", "Site L4: construction site"),
        },
        {
          kind: "image",
          src: l4Parkplatz,
          caption: t("Fläche L4: Parkplatz", "Site L4: car park"),
        },
        {
          kind: "image",
          src: l4Spielplatz,
          caption: t("Fläche L4: Spielplatz", "Site L4: playground"),
        },
        {
          kind: "image",
          src: giebelBaustelle,
          caption: t(
            "Beispiel Giebel: Baustelle",
            "Giebel example: construction site"
          ),
        },
        {
          kind: "image",
          src: giebelParkplatz,
          caption: t("Beispiel Giebel: Parkplatz", "Giebel example: car park"),
        },
        {
          kind: "image",
          src: giebelSpielplatz,
          caption: t(
            "Beispiel Giebel: Spielplatz",
            "Giebel example: playground"
          ),
        },
        {
          kind: "video",
          src: "https://assets.cismet.de/cache/carmaplan-camping-tour-720p.mp4",
          caption: t(
            "Campingplatz in Tholey: Rundflug vom Ankommen bis in die Nacht",
            "Campsite in Tholey: a flight around it from arrival into the night"
          ),
        },
      ],
    },
    license: "MIT",
    effortDays: 35,
    status: "developing",
  },
  {
    id: "flow-2d",
    group: "Strömungspartikel",
    title: t("Fließpartikel auf der Karte", "Flow particles on the map"),
    lead: t(
      "Partikel zeigen Richtung und Geschwindigkeit des Wassers aus einer Starkregensimulation: flach über der Karte oder in der 3D-Ansicht auf einer oder mehreren Ebenen in fester Höhe über dem Gelände.",
      "Particles show the direction and speed of the water from a heavy-rain simulation: flat over the map, or in the 3D view on one or more levels at a fixed height above the ground."
    ),
    description: t(
      [
        "Das Modul ist die Portierung der Fließpartikel aus der bisherigen Starkregengefahrenkarte, die auf Leaflet lief, auf MapLibre GL. MapLibre ist die Kartenbibliothek, auf der carma heute aufbaut.",
        "Grundlage sind die u- und v-Komponenten der Fließgeschwindigkeit aus der Simulation, als GeoTIFF vom Rasterdienst des Szenarios. Geladen wird nur der sichtbare Ausschnitt. Für ein festes Gebiet lässt sich das Raster vorab laden, dann braucht es beim Verschieben keine weitere Anfrage.",
        "Gezeichnet wird wie im Original auf einer eigenen Zeichenfläche über der Karte: Jedes Bild lässt die vorhandenen Spuren etwas verblassen und setzt je Partikel ein kurzes Stück Linie an. So entstehen die dünnen, auslaufenden Striche. Anzahl, Tempo und Strichstärke richten sich nach der Zoomstufe, bis zu 40.000 Partikel gleichzeitig. Wird die Hintergrundkarte gewechselt, läuft die Animation unverändert weiter.",
        "Neu gegenüber der Leaflet-Fassung: Die Partikel laufen weiter, während die Karte verschoben, gezoomt, gedreht oder geneigt wird. Die Umrechnung vom Boden auf den Bildschirm ist eine projektive Abbildung, die einmal je Kamerastellung bestimmt wird. Pro Partikel kostet das neun Multiplikationen und eine Division.",
        "In der geneigten 3D-Ansicht verschwinden die Partikel hinter Gebäuden (LoD2), Bäumen und 3D-Tiles. Dazu liest das Modul den Tiefenpuffer der Karte aus, ein eigenes Gebäudemodell braucht es nicht. Das gilt für jedes 3D-Objekt, das MapLibre zeichnet, und setzt WebGL2 voraus.",
        "Dasselbe Modul kann die Partikel auch in die 3D-Szene der Karte zeichnen statt auf die Fläche darüber. Sie laufen dann in einer festen Höhe über dem Gelände, auf Wunsch auf mehreren Ebenen übereinander, und alles, was davor steht, verdeckt sie pixelgenau. Jede Ebene zeigt dasselbe Strömungsfeld; eigene Daten je Höhe braucht es nicht. Dafür zeichnet MapLibre die Karte bei jedem Partikelbild neu. Ohne WebGL2 fällt das Modul auf die flache Zeichnung zurück.",
      ],
      [
        "The module ports the flow particles of the previous heavy-rain hazard map, which ran on Leaflet, to MapLibre GL. MapLibre is the map library carma builds on today.",
        "The input is the u and v components of the flow velocity from the simulation, as GeoTIFF from the scenario's raster service. Only the visible area is loaded. For a fixed area the raster can be loaded in advance; panning then needs no further request.",
        "As in the original, the particles are drawn on a canvas of their own above the map: each frame fades the existing trails a little and adds a short piece of line per particle. That gives the thin, tapering strokes. Number, speed and line width follow the zoom level, up to 40,000 particles at once. When the background map changes, the animation keeps running unchanged.",
        "New compared with the Leaflet version: the particles keep running while the map is panned, zoomed, rotated or tilted. The conversion from the ground to the screen is a projective mapping, worked out once per camera position. Per particle it costs nine multiplications and one division.",
        "In the tilted 3D view the particles disappear behind buildings (LoD2), trees and 3D Tiles. For this the module reads the map's depth buffer; it needs no building model of its own. This works for every 3D object MapLibre draws and requires WebGL2.",
        "The same module can also draw the particles into the map's 3D scene instead of onto the layer above it. They then run at a fixed height above the ground, on several levels one above the other if wanted, and anything in front of them hides them to the pixel. Every level shows the same flow field; no separate data per height is needed. In return MapLibre redraws the map for every particle frame. Without WebGL2 the module falls back to the flat drawing.",
      ]
    ),
    path: "src/mapping-addons/FlowFieldParticles/createFlowLayer.ts",
    demo: {
      kind: "live",
      note: t(
        "Starkregenszenario auf einer MapLibre-Karte",
        "Heavy-rain scenario on a MapLibre map"
      ),
    },
    license: "MIT",
    effortDays: 16,
    funding: [{ by: DZW, days: 5.5 }],
    status: "funding",
  },
  {
    id: "flow-volume",
    group: "Strömungspartikel",
    title: t("Freie 3D-Partikel", "Free 3D particles"),
    lead: t(
      "Die Partikel bewegen sich frei durch ein räumliches Windfeld, seitlich ebenso wie auf und ab.",
      "The particles move freely through a spatial wind field, sideways as well as up and down."
    ),
    description: t(
      [
        "Die Partikel bewegen sich durch ein dreidimensionales Windfeld. Das Feld enthält auch die senkrechte Komponente des Windes: Vor einem Gebäude steigt die Luft auf, dahinter sinkt sie wieder ab. Die Fließpartikel auf der Karte kennen nur eine Ebene, hier kommen die Höhen aus den Daten.",
        "Die Demo zeigt einen Testlauf des Stadtklimamodells PALM-4U rund um das Rathaus in Barmen: 1200 mal 1200 Meter in Zellen von 5 Metern, das Stundenmittel um 21 Uhr, die unteren 12 von 39 Schichten bis 60 Meter Höhe. Die Schichten folgen dem Gelände, Gebäude sind ausgespart. Der Datensatz ist ein Test und beschreibt keine gemessene Nacht. Ein Skript schreibt die Werte aus der NetCDF-Ausgabe des Modells in eine kompakte Binärdatei, hier gut 4 MB, die einmal geladen wird.",
        "Jeder Partikel bewegt sich mit dem Wind an seiner Stelle, zwischen den Zellen gemittelt. Gerät er in ein Gebäude, verlässt er das Modell oder steigt er oben hinaus, entsteht er an einer sichtbaren Stelle neu. Die Anzahl richtet sich nach der sichtbaren Bodenfläche und der dargestellten Höhe, höchstens 40.000. Die Farbe zeigt die Windgeschwindigkeit, wahlweise die Höhe über dem Boden.",
        "Gezeichnet wird mit WebGL2 im 3D-Raum der Karte, jede Spur in ihrer Höhe über dem Gelände. Gebäude, Gelände und das fotorealistische Mesh verdecken die Partikel dahinter. Ein schwacher Kasten zeigt den Raum des Modells auch dann, wenn die Partikel bei kleiner Zoomstufe ruhen. Die Anwendung kann ihn auswählen und auf ihn zoomen. Ohne WebGL2 erscheint das flache Feld.",
      ],
      [
        "The particles move through a three-dimensional wind field. The field also holds the vertical component of the wind: in front of a building the air rises, behind it it sinks again. The flow particles on the map know only one level; here the heights come from the data.",
        "The demo shows a test run of the urban climate model PALM-4U around the town hall in Barmen: 1200 by 1200 metres in cells of 5 metres, the hourly mean at 9 pm, the lower 12 of 39 layers up to a height of 60 metres. The layers follow the terrain; buildings are left out. The data set is a test and does not describe a measured night. A script writes the values from the model's NetCDF output into a compact binary file, here just over 4 MB, which is loaded once.",
        "Each particle moves with the wind at its position, averaged between the cells. If it runs into a building, leaves the model or rises out of the top, it starts again at a visible spot. The number follows the visible ground area and the height shown, at most 40,000. The colour shows the wind speed, or optionally the height above the ground.",
        "The particles are drawn with WebGL2 in the map's 3D space, each trail at its height above the terrain. Buildings, terrain and the photorealistic mesh hide the particles behind them. A faint box shows the model's space even when the particles rest at low zoom levels. The application can select it and zoom to it. Without WebGL2 the flat field appears.",
      ]
    ),
    path: "src/mapping-addons/FlowFieldParticles/createFlowVolumeLayer.ts",
    demo: {
      kind: "live",
      note: t(
        "Windfeld als Volumen über der Stadt",
        "Wind field as a volume above the city"
      ),
    },
    license: "MIT",
    effortDays: 7.5,
    funding: [{ by: DZW, days: 4 }],
    status: "funding",
  },
  {
    id: "flow-debris",
    group: "Strömungspartikel",
    title: t("Treibgut auf dem Abfluss", "Debris on the runoff"),
    lead: t(
      "Schaum, Treibgut, Blätter, Luftblasen und Ölschlieren treiben auf dem abfließenden Regenwasser und werden um Hindernisse wie Autos herumgetragen.",
      "Foam, debris, leaves, air bubbles and oil streaks drift on the running rainwater and are carried around obstacles such as cars."
    ),
    description: t(
      [
        "Im fotorealistischen 3D-Mesh gehen die üblichen Fließpartikel unter. Eine Wasserfläche allein zeigt die Strömung aber auch nicht, und Wellen werfen nur bei Sonne Schatten, die bei Starkregen selten scheint. Darum sehen die Partikel hier aus wie das, was bei Starkregen im Wasser treibt: Schaum, Treibgut, Blätter, Luftblasen und Ölfilm. Wie die Fließpartikel zeigen sie Richtung und Tempo des Wassers.",
        "Grundlage ist die Starkregensimulation, also die maximale Wassertiefe und die Fließgeschwindigkeit, dazu das Geländemodell DGM1. Die Wasseroberfläche liegt um die maximale Tiefe über dem Gelände, die Partikel treiben mit der simulierten Geschwindigkeit auf ihr. Damit die Bewegung aus der Höhe zu sehen ist, laufen sie 1,8-mal so schnell. Der Weg des Wassers ändert sich dadurch nicht.",
        "Jede Art verhält sich anders. Schaumflocken zerplatzen nach und nach, Treibgut und Blätter drehen sich, Luftblasen gibt es nur auf schnellerem Wasser, Ölfilme nur auf langsamem, wo sie in Regenbogenfarben schillern. In Wirbeln, Senken und hinter Ecken altern die Partikel langsamer und sammeln sich dort. Bei schwächerem Regen sind es weniger.",
        "Parkende Autos kommen in der Simulation nicht vor, sie rechnet auf dem nackten Gelände. Das Modul erkennt sie im Mesh als Hindernisse von 0,4 bis 3 Meter Höhe auf nasser Fläche, die Partikel gleiten an ihnen entlang. Zustand und Bewegung der bis zu 65.536 Partikel rechnet die Grafikkarte, gezeichnet werden sie auf der Wasseroberfläche in der 3D-Szene der Karte.",
      ],
      [
        "In the photorealistic 3D mesh the usual flow particles get lost. A water surface on its own does not show the flow either, and waves cast shadows only in sunshine, which is rare during heavy rain. So the particles here look like what drifts in the water during heavy rain: foam, debris, leaves, air bubbles and oil film. Like the flow particles, they show the direction and speed of the water.",
        "The input is the heavy-rain simulation, that is the maximum water depth and the flow velocity, plus the DGM1 terrain model. The water surface lies the maximum depth above the ground, and the particles drift on it at the simulated speed. So that the movement can be seen from above, they run 1.8 times as fast. The path of the water stays the same.",
        "Each kind behaves differently. Foam flakes burst one by one, debris and leaves turn, air bubbles appear only on faster water and oil films only on slow water, where they shimmer in rainbow colours. In eddies, hollows and behind corners the particles age more slowly and gather there. In lighter rain there are fewer of them.",
        "Parked cars do not appear in the simulation, which works on the bare terrain. The module detects them in the mesh as obstacles 0.4 to 3 metres high on wet ground, and the particles glide along them. The graphics card computes the state and movement of the up to 65,536 particles, which are drawn on the water surface in the map's 3D scene.",
      ]
    ),
    path: t(
      "noch nicht in cage (carma, Zweig runoff-water-3d)",
      "not in cage yet (carma, branch runoff-water-3d)"
    ),
    demo: {
      kind: "clip",
      src: treibgutMesh,
      caption: t(
        "Treibgut auf dem Abfluss im fotorealistischen Mesh, erster Stand vom 6. Dezember 2026",
        "Debris on the runoff in the photorealistic mesh, first version of 6 December 2026"
      ),
    },
    license: "MIT",
    effortDays: 10,
    status: "developing",
  },
  {
    id: "wms-blend",
    title: t("WMS-Überblendung", "WMS crossfade"),
    lead: t(
      "Die Zeitschritte einer WMS-Zeitreihe gehen weich ineinander über, auch zwischen zwei gelieferten Bildern.",
      "The time steps of a WMS time series blend smoothly into one another, also between two delivered images."
    ),
    description: t(
      [
        "Das Modul ist die Portierung der Zeitreihen-Überblendung aus der bisherigen Leaflet-Bibliothek für Umweltkarten (Starkregen, Hochwasser, Hitze) auf MapLibre GL. Zu jedem Zeitschritt gehört ein WMS-Bild, dazwischen liegen 20 Zwischenstufen. Der Schieberegler läuft in diesen Stufen, und das Bild blendet weich von einem Zeitschritt zum nächsten über.",
        "Je Zeitschritt wird ein Bild für den ganzen Ausschnitt geladen, keine Kacheln, denn für die Überblendung müssen zwei Bilder Pixel für Pixel dieselbe Fläche zeigen. Die Bilder sind auf jeder Achse 1,5-mal so groß wie der Ausschnitt, ein Verschieben innerhalb dieses Rands braucht keine neue Anfrage. Bis zu sechs Bilder laden gleichzeitig, die für die aktuelle Stellung des Reglers zuerst. Nach dem Zoomen oder einem weiteren Verschieben bleibt das alte Bild an seiner Stelle stehen, bis die neuen Bilder da sind. Die Karte wird also nicht leer.",
        "Die beiden Bilder werden in eine Zeichenfläche gemalt, jedes mit der Deckkraft, die zur Stellung des Reglers gehört. Die Kurve dafür ist die der Leaflet-Fassung: Zur Mitte einer Überblendung hin steigt die Summe der Deckkräfte etwas über 1, weil zwei halbdurchsichtige Bilder übereinander sonst dunkler wirken als jedes allein. Neu ist ein Ausgleich am Ruhepunkt, damit ein stehendes Bild genauso aussieht wie die normale Kartenebene.",
        "Regler, Wiedergabe und die Zeile in der Ebenenleiste stellt carma selbst, das ist offener Code. Im Ruhezustand zeigt carma eine gewöhnliche WMS-Kachelebene, die Überblendung übernimmt nur, solange die Zeitreihe läuft oder der Regler bewegt wird. Ohne dieses Modul springt der Regler von Zeitschritt zu Zeitschritt, es fehlt dann nur der weiche Übergang.",
        "Im Einsatz ist es für die Starkregenszenarien T50 und T100, zwei Stunden in 24 Schritten, und für die Tagesgänge der PALM-4U-Klimaindizes PET, gefühlte Temperatur und UTCI von 6 bis 20 Uhr. Die Demo oben zeigt den PET-Tagesgang rund um das Rathaus in Barmen.",
      ],
      [
        "The module ports the time-series crossfade of the previous Leaflet library for environmental maps (heavy rain, flooding, heat) to MapLibre GL. Each time step has one WMS image, with 20 intermediate steps in between. The slider moves in these steps, and the image fades smoothly from one time step to the next.",
        "For each time step one image is loaded for the whole view, not tiles, because for the crossfade two images have to show the same area pixel for pixel. The images are 1.5 times the size of the view on each axis, so panning within that margin needs no new request. Up to six images load at once, those for the current slider position first. After zooming or panning further, the old image stays in place until the new images have arrived, so the map never goes blank.",
        "The two images are painted into one canvas, each with the opacity that belongs to the slider position. The curve for this is the one from the Leaflet version: towards the middle of a crossfade the sum of the opacities rises a little above 1, because two semi-transparent images on top of each other would otherwise look darker than either alone. New is a correction at the resting point, so that a still image looks exactly like the normal map layer.",
        "Slider, playback and the row in the layer bar come from carma itself, which is open code. At rest carma shows an ordinary WMS tile layer; the crossfade takes over only while the time series runs or the slider moves. Without this module the slider jumps from time step to time step, and only the smooth transition is missing.",
        "It is in use for the heavy-rain scenarios T50 and T100, two hours in 24 steps, and for the daily cycles of the PALM-4U climate indices PET, perceived temperature and UTCI from 6 am to 8 pm. The demo above shows the PET daily cycle around the town hall in Barmen.",
      ]
    ),
    path: "src/mapping-addons/WmsBlend",
    demo: {
      kind: "live",
      note: t("Zeitreihe mit Zeitschieber", "Time series with a time slider"),
    },
    license: "MIT",
    effortDays: 4.5,
    funding: [{ by: DZW, days: 3 }],
    status: "funding",
  },
  {
    id: "tilt-shift",
    title: t("Tilt-Shift-Miniatur", "Tilt-shift miniature"),
    lead: t(
      "Die 3D-Stadt wirkt wie ein Modell: Oben und unten im Bild wird sie unscharf, wie auf einem Foto mit Tilt-Shift-Objektiv.",
      "The 3D city looks like a model: at the top and bottom of the picture it turns blurred, as in a photo taken with a tilt-shift lens."
    ),
    description: t(
      [
        "Die Miniaturansicht lässt die 3D-Stadt wie ein Modell auf dem Tisch wirken. Ein waagerechter Streifen bleibt scharf, darüber und darunter nimmt die Unschärfe zu, wie bei einem Foto mit Tilt-Shift-Objektiv.",
        "Die Unschärfe macht der Browser. Über der Karte liegen schmale Streifen mit dem CSS-Filter backdrop-filter, die Karte selbst wird unverändert gezeichnet. Je Seite sind es vier Streifen übereinander, nach außen zeichnet jeder doppelt so stark weich wie der vorige. So wächst die Unschärfe stufenlos an. Eine einzelne weichgezeichnete Fläche würde nur zwischen scharf und verschwommen überblenden, und das sieht eher nach Dunst aus als nach einem Objektiv.",
        "Vier Werte bestimmen das Aussehen: die Lage des scharfen Streifens, seine Höhe, die Länge des Übergangs und die Stärke der Unschärfe, standardmäßig 8 Pixel am Rand. Der scharfe Streifen sitzt etwas unterhalb der Bildmitte, denn dort liegt bei geneigter Kamera der nahe Boden. Eine Anwendung legt die Werte in ihrer Konfiguration fest und kann einen Knopf zum Ein- und Ausschalten dazunehmen.",
        "Die Streifen stehen fest auf dem Bildschirm und wissen nichts von der Entfernung der Gebäude, sie folgen weder Neigung noch Zoom. Eine Unschärfe nach echter Tiefe bräuchte den Tiefenpuffer der Karte, und den gibt MapLibre nicht heraus. Die Ansicht gibt es nur in 3D.",
      ],
      [
        "The miniature view makes the 3D city look like a model on a table. A horizontal band stays sharp; above and below it the blur increases, as in a photo taken with a tilt-shift lens.",
        "The browser does the blurring. Narrow strips with the CSS filter backdrop-filter lie over the map; the map itself is drawn unchanged. There are four strips on each side, one above the other, and towards the edge each one blurs twice as strongly as the one before. That way the blur grows smoothly. A single blurred area would only fade between sharp and blurred, which looks more like haze than like a lens.",
        "Four values set the look: the position of the sharp band, its height, the length of the transition and the strength of the blur, 8 pixels at the edge by default. The sharp band sits a little below the middle of the picture, because that is where the near ground lies when the camera is tilted. An application sets the values in its configuration and can add a button to switch the view on and off.",
        "The strips are fixed on the screen and know nothing about the distance of the buildings; they follow neither tilt nor zoom. A blur by true depth would need the map's depth buffer, and MapLibre does not hand it out. The view is available in 3D only.",
      ]
    ),
    path: "libraries/mapping/addons/src/addons/TiltShift",
    demo: {
      kind: "clip",
      video: true,
      src: "https://assets.cismet.de/cache/tiltshift-orbit-720p.mp4",
      caption: t(
        "Einmal um das Rathaus in Wuppertal-Barmen, im fotorealistischen 3D-Mesh",
        "Once around the town hall in Wuppertal-Barmen, in the photorealistic 3D mesh"
      ),
    },
    license: "MIT",
    effortDays: 2.5,
    funding: [{ by: DZW, days: 2.5 }],
    acknowledgement: {
      stamp: t(
        "durch den DigiTal Zwilling Wuppertal",
        "by the DigiTal Zwilling Wuppertal"
      ),
      text: t(
        "Danke an den DigiTal Zwilling Wuppertal, der die 2,5 Personentage für die Entwicklung der Tilt-Shift-Miniatur übernommen hat. Das Modul steht damit allen unter MIT-Lizenz zur Verfügung.",
        "Thanks to the DigiTal Zwilling Wuppertal, which covered the 2.5 person-days for developing the tilt-shift miniature. The module is now available to everyone under the MIT licence."
      ),
    },
    status: "freed",
  },
  {
    id: "i3s-reader",
    title: t("I3S-Leser für 3D-Meshes", "I3S reader for 3D meshes"),
    lead: t(
      "Karten von carma zeigen 3D-Meshes im ArcGIS-Format I3S, gelesen vom Dienst des Anbieters, als wären es 3D Tiles.",
      "carma maps show 3D meshes in the ArcGIS format I3S, read from the provider's service, as if they were 3D Tiles."
    ),
    description: t(
      [
        "I3S ist das Format, in dem ArcGIS-Szenendienste 3D-Daten ausliefern, inzwischen ein OGC-Standard. Die Karten von carma zeichnen 3D-Meshes im Format 3D Tiles. Mit diesem Modul lesen sie auch ein 3D-Mesh im Format I3S 1.7 (Integrated Mesh) unmittelbar vom Dienst des Anbieters, ohne Umrechnung und ohne eigene Kopie der Daten. Der erste Dienst, für den es gebaut wurde, ist das landesweite 3D-Mesh von Geobasis NRW.",
        "Das Modul ist eine Erweiterung für die 3D-Tiles-Darstellung. Fragt die Karte die Adresse des Dienstes an, antwortet es mit einem 3D-Tiles-Baum, den es aus der Knotenstruktur des Dienstes erzeugt. Der Baum ist in Teile zerlegt, die Knotenlisten des Dienstes werden erst geladen, wenn die Kamera in ihre Nähe kommt. Die Detailstufen ergeben sich aus den Schwellwerten, die der Dienst je Knoten mitliefert.",
        "Für jeden Knoten baut der Browser ein glTF-Modell. Er entpackt die Draco-komprimierte Geometrie und rechnet die Koordinaten aus UTM in das erdzentrierte System um, das 3D Tiles erwartet. Die Skalierung der Koordinaten steht in den Metadaten der Draco-Daten, die der übliche Decoder nicht ausgibt; das Modul liest sie selbst aus. Die Textur des Knotens, JPEG oder PNG, wird unverändert übernommen. Licht und Schatten sind im Luftbild schon enthalten, darum wird das Mesh ohne eigene Beleuchtung gezeichnet.",
        "Voraussetzung ist ein Dienst in einem UTM-System (ETRS89 oder WGS84) mit Draco-komprimierter Geometrie. Andere I3S-Ebenen wie Gebäude oder Punktwolken liest das Modul nicht. Eigene Abhängigkeiten hat es keine: Den Draco-Decoder und die Netzwerkanfragen stellt die Anwendung.",
        "carma meldet das Modul als Format „i3s“ an. Ein Vektorstil trägt einen solchen Dienst dann wie jedes andere 3D-Mesh ein. Ohne das Modul wird ein Mesh in diesem Format nicht angezeigt.",
      ],
      [
        "I3S is the format in which ArcGIS scene services deliver 3D data, now an OGC standard. carma maps draw 3D meshes in the 3D Tiles format. With this module they also read a 3D mesh in I3S 1.7 (Integrated Mesh) directly from the provider's service, without conversion and without keeping a copy of the data. The first service it was built for is the statewide 3D mesh of Geobasis NRW.",
        "The module is an extension of the 3D Tiles rendering. When the map requests the service's address, the module answers with a 3D Tiles tree that it builds from the service's node structure. The tree is split into parts, and the service's node pages are loaded only when the camera comes near them. The levels of detail follow from the thresholds the service supplies for each node.",
        "For each node the browser builds a glTF model. It unpacks the Draco-compressed geometry and converts the coordinates from UTM into the earth-centred system that 3D Tiles expects. The scaling of the coordinates is stored in the metadata of the Draco data, which the usual decoder does not output; the module reads it itself. The node's texture, JPEG or PNG, is taken over unchanged. Light and shadow are already part of the aerial image, so the mesh is drawn without lighting of its own.",
        "It needs a service in a UTM system (ETRS89 or WGS84) with Draco-compressed geometry. Other I3S layers such as buildings or point clouds are not read. The module has no dependencies of its own: the application provides the Draco decoder and the network requests.",
        "carma registers the module as the format “i3s”. A vector style then adds such a service like any other 3D mesh. Without the module a mesh in this format is not shown.",
      ]
    ),
    path: "src/mapping-addons/I3sReader",
    demo: {
      kind: "carousel",
      slides: [
        {
          kind: "image",
          src: nrwMeshWuppertal,
          caption: t(
            "Das 3D-Mesh von Geobasis NRW über Wuppertal im Geoportal, gelesen mit dem I3S-Leser",
            "The 3D mesh of Geobasis NRW over Wuppertal in the geoportal, read with the I3S reader"
          ),
        },
      ],
    },
    license: "MIT",
    effortDays: 1,
    status: "developing",
  },
  {
    id: "carma-pm",
    title: "carmaPM",
    lead: t(
      "Projektionsstudio für Stadtmodelle: Es kalibriert den Projektor und korrigiert die Projektion, damit Kartenebenen passgenau auf einem physischen Modell liegen.",
      "Projection studio for city models: it calibrates the projector and corrects the projection so that map layers fit exactly onto a physical model."
    ),
    description: t(
      [
        "carmaPM projiziert Karteninhalte auf ein gedrucktes Stadtmodell, so dass jeder Bildpunkt an der passenden Stelle des Modells landet. Das Modell des Wuppertaler Zoos ist im Maßstab 1:2000 gedruckt und gut 1,80 mal 1,00 Meter groß. Die Anwendung läuft als Desktop-Programm auf dem Rechner am Projektor.",
        "Die erste Fassung verzerrte das Bild in 2D über seine Ecken (affine Transformation). Das war weniger genau und taugte nur für Modelle mit geringen Höhenunterschieden. Die heutige bestimmt den Projektor selbst: Position, Ausrichtung, Brennweite und Objektivverschiebung, bezogen auf das Modell in Millimetern. Wird ein Modellteil ausgetauscht, ist keine neue Kalibrierung nötig.",
        "Die Einrichtung folgt fünf Schritten: Einrichten (3D-Modell, Kartenquelle und Projektor), Arbeitslicht zum Ausrichten und Scharfstellen, Kalibrieren, Prüfen und Live. Beim Kalibrieren fährt man mit einem Fadenkreuz nacheinander Passpunkte auf dem Modell an, beim Zoo sind es 24, ab sechs Punkten wird gerechnet. Bei sorgfältiger Arbeit liegt die Abweichung bei 0,5 bis 2 Pixeln. Beim Prüfen liegen die Kanten des 3D-Modells auf dem gedruckten Modell, so sieht man, ob beides zusammenpasst.",
        "Der Inhalt ist eine Webseite: das Geoportal in einer Ansicht ohne Bedienelemente, fest auf den Ausschnitt des Modells eingestellt. carmaPM nimmt sie mit bis zu 30 Bildern pro Sekunde auf und legt sie nach ihrer Lage in der Welt auf das Modell. Wände übernehmen die Farbe der Kante, auf der sie stehen. Andere Webkarten wie das Masterportal kommen ebenso in Frage: Es reicht eine fernsteuerbare Instanz ohne Bedienoberfläche.",
        "carmaPM ist dabei nur die Engine für Projektionskorrektur und Kalibrierung. Die Fernsteuerung vom Smartphone aus, mit Szenen, Hervorhebungen, Schattenwurf, Zeitreihen und einem Zeiger, gehört zu carma und ist dort schon enthalten.",
      ],
      [
        "carmaPM projects map content onto a printed city model so that every pixel lands in the right place on the model. The model of Wuppertal Zoo is printed at a scale of 1:2000 and measures just over 1.80 by 1.00 metres. The application runs as a desktop program on the computer at the projector.",
        "The first version distorted the image in 2D by its corners (affine transformation). That was less accurate and suited only models with small differences in height. Today's version determines the projector itself: position, orientation, focal length and lens shift, relative to the model in millimetres. When part of the model is replaced, no new calibration is needed.",
        "Setting up follows five steps: set-up (3D model, map source and projector), work light for aligning and focusing, calibration, checking and live. To calibrate, you move a crosshair to control points on the model one after another; the zoo has 24, and the calculation starts from six points. With careful work the deviation is 0.5 to 2 pixels. During the check the edges of the 3D model lie on the printed model, so you can see whether the two match.",
        "The content is a web page: the geoportal in a view without controls, fixed to the extent of the model. carmaPM captures it at up to 30 frames per second and lays it onto the model according to its position in the world. Walls take the colour of the edge they stand on. Other web maps such as the Masterportal work as well: a remotely controllable instance without a user interface is enough.",
        "carmaPM is only the engine for projection correction and calibration. The remote control from a smartphone, with scenes, highlights, shadows, time series and a pointer, is part of carma and already included there.",
      ]
    ),
    path: "apps/carmaPM",
    demo: {
      kind: "carousel",
      slides: [
        { kind: "image", src: flug, caption: t("Flug", "Flight") },
        {
          kind: "image",
          src: highlighting,
          caption: t("Hervorhebung", "Highlighting"),
        },
        { kind: "image", src: schatten, caption: t("Schatten", "Shadows") },
        {
          kind: "image",
          src: zeitreise,
          caption: t("Zeitreise", "Time travel"),
        },
        {
          kind: "image",
          src: studioEinrichten,
          caption: t(
            "Studio, Schritt 1: Zwilling, Kartenquelle und Projektor einrichten",
            "Studio, step 1: set up the twin, the map source and the projector"
          ),
        },
        {
          kind: "image",
          src: studioArbeitslicht,
          caption: t(
            "Schritt 2: Weißes Licht zum Ausrichten und Scharfstellen des Projektors",
            "Step 2: white light for aligning and focusing the projector"
          ),
        },
        {
          kind: "image",
          src: studioKalibrieren,
          caption: t(
            "Schritt 3: Passpunkte am Modell mit dem Fadenkreuz anfahren",
            "Step 3: move the crosshair to the control points on the model"
          ),
        },
        {
          kind: "image",
          src: studioPruefen,
          caption: t(
            "Schritt 4: Die Kanten des Zwillings liegen zur Kontrolle auf dem Modell",
            "Step 4: the edges of the twin lie on the model as a check"
          ),
        },
        {
          kind: "image",
          src: studioLive,
          caption: t(
            "Schritt 5: Die Karte auf dem Modell des Wuppertaler Zoos, Maßstab 1:2000",
            "Step 5: the map on the model of Wuppertal Zoo, scale 1:2000"
          ),
        },
      ],
    },
    license: "carmaPM Badge License 1.0",
    licenseNote: t(
      "Eigene Lizenz nach Vorbild der MIT-Lizenz, mit Pflicht zu einer Plakette „carmaPM“ am Modell oder am Projektor.",
      "A licence of its own, modelled on the MIT licence, with the obligation to show a “carmaPM” badge on the model or the projector."
    ),
    effortDays: 85,
    status: "caged",
  },
  {
    id: "map-arena",
    group: "Agenten",
    title: "Map-Arena",
    lead: t(
      "Trainingsumgebung, in der ein Agent einen Vektorkartenstil an ein vorhandenes Vorbild angleicht.",
      "Training environment in which an agent matches a vector map style to an existing reference."
    ),
    description: t(
      [
        "Zwei Karten stehen nebeneinander auf derselben Kameraposition: links das Vorbild, etwa ein WMS oder ein anderer Kartenstil, rechts der Kandidat. Ein Agent ändert den Vektorstil des Kandidaten so lange, bis beide Darstellungen gleich aussehen. Die Seite misst an festen Kartenausschnitten, wie ähnlich sich die beiden Bilder sind, und jeder Schritt landet in einer Git-Historie. Wer zuschaut, markiert Stellen auf der Karte, die der Agent als Nächstes angeht, und liest dort seine Antworten.",
      ],
      [
        "Two maps sit side by side at the same camera position: on the left the reference, such as a WMS or another map style, on the right the candidate. An agent changes the candidate's vector style until both look the same. The page measures how similar the two images are at fixed map extents, and every step lands in a Git history. Whoever watches marks places on the map for the agent to tackle next and reads its answers there.",
      ]
    ),
    demo: {
      kind: "carousel",
      slides: [
        {
          kind: "image",
          src: arenaStyles,
          caption: t(
            "Vorbild und Kandidat am Rathaus Barmen, darunter die Messwerte und beide Stile",
            "Reference and candidate at the Barmen town hall, below them the scores and both styles"
          ),
        },
        {
          kind: "image",
          src: arenaDiff,
          caption: t(
            "Dieselbe Stelle mit den Abweichungen vom Vorbild in Rot",
            "The same place with the differences from the reference in red"
          ),
        },
      ],
    },
    license: "MIT",
    effortDays: 20,
    status: "inUse",
  },
  {
    id: "legion",
    group: "Agenten",
    title: "Legion",
    lead: t(
      "Lokale Arbeitsumgebung, in der viele Coding-Agenten gleichzeitig an unserer Software arbeiten.",
      "Local workspace in which many coding agents work on our software at the same time."
    ),
    description: t(
      [
        "Jeder Arbeitsbereich ist ein Ordner, jede Sitzung ein Agent mit eigenem Auftrag: Claude Code, Codex oder ein lokales Modell, auf Wunsch in einem eigenen Git-Worktree. Rückfragen, Freigaben und Planentscheidungen erscheinen als Karten; eine wartende Sitzung färbt sich gold und meldet sich mit einem Ton. Offene Punkte am Ende einer Antwort lassen sich mit einem Klick erledigen, auch direkt aus der Übersicht. Ruhende Sitzungen schlafen und laufen beim nächsten Auftrag weiter, und wird der Kontext voll, übergibt Legion an eine frische Sitzung.",
        "Neben jeder Sitzung liegt eine Seitenleiste mit Dateibaum und Diffs für jeden Arbeitsschritt, Terminals, Hintergrundprozessen wie Entwicklungsservern und Specula, einem eigenen Browser, den die Agenten steuern und den man live mitbedienen kann. Erzeugte Dateien und Links legen die Sitzungen in eine Ablage über dem Eingabefeld.",
        "Ein Arbeitsbereich kann zum Assistenten werden, mit Posteingang, geplanten Aufgaben und Aufgabenlisten. Legion läuft als Desktop-App auf dem eigenen Rechner und ist nach Kopplung per QR-Code auch vom Smartphone aus erreichbar.",
      ],
      [
        "Each workspace is a folder, each session an agent with a task of its own: Claude Code, Codex or a local model, in a Git worktree of its own if wanted. Questions, approvals and plan decisions appear as cards; a waiting session turns gold and makes a sound. Open points at the end of an answer can be settled with one click, also straight from the overview. Idle sessions sleep and carry on with the next task, and when the context fills up, Legion hands over to a fresh session.",
        "Next to each session is a side panel with the file tree and diffs for every work step, terminals, background processes such as development servers, and Specula, a browser of its own that the agents control and that you can use live alongside them. Sessions put the files and links they produce on a shelf above the input field.",
        "A workspace can become an assistant, with an inbox, scheduled tasks and task lists. Legion runs as a desktop app on your own computer and, once paired by QR code, can be reached from a smartphone as well.",
      ]
    ),
    license: "MIT",
    effortDays: 50,
    status: "inUse",
  },
  {
    id: "carma-ai",
    group: "Agenten",
    title: "carmaAI",
    lead: t(
      "Anbindung von KI-Assistenten an unsere Produkte, zuerst an das Geoportal.",
      "Connecting AI assistants to our products, starting with the geoportal."
    ),
    description: t(
      [
        "carmaAI stellt einen MCP-Server bereit, über den ein KI-Assistent wie Claude das Geoportal bedient: Karten im Katalog suchen, Adressen und Orte finden, Sachdaten an einer Stelle abfragen, Kartenlinks erzeugen, Zusatzmodule starten sowie Workflows speichern und ausführen. Die Werkzeuge liegen in einer gemeinsamen Bibliothek, so dass weitere Zugänge dazukommen können, etwa ein Assistent direkt in der Anwendung.",
        "Im Beispiel soll der Assistent die letzte Wahl in Wuppertal nach Stadtbezirken aufbereiten. Er holt die Ergebnisse der Bezirksvertretungswahl 2025 und legt daraus eine eigene Ebene an: stärkste Partei als Flächenfarbe, Stimmenanteile als Kreisdiagramm je Bezirk, dazu eine Tabelle im Chat.",
      ],
      [
        "carmaAI provides an MCP server through which an AI assistant such as Claude operates the geoportal: searching maps in the catalogue, finding addresses and places, querying the data at a location, creating map links, starting add-ons, and saving and running workflows. The tools sit in a shared library, so further ways in can be added, for example an assistant directly in the application.",
        "In the example the assistant is asked to break down the last election in Wuppertal by city district. It fetches the results of the 2025 district council election and builds a layer of its own from them: the strongest party as the fill colour, vote shares as a pie chart per district, and a table in the chat.",
      ]
    ),
    demo: {
      kind: "carousel",
      slides: [
        {
          kind: "image",
          src: aiFrage,
          caption: t(
            "Die Frage an den Assistenten, neben dem Geoportal",
            "The question to the assistant, next to the geoportal"
          ),
        },
        {
          kind: "image",
          src: aiWahlEbene,
          caption: t(
            "Die Antwort: Bezirksvertretungswahl 2025 als eigene Ebene, mit Tabelle im Chat",
            "The answer: the 2025 district council election as a layer of its own, with a table in the chat"
          ),
        },
      ],
    },
    license: "MIT",
    effortDays: 20,
    status: "developing",
  },
];
