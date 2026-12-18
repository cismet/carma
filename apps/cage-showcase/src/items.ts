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

/**
 * The caged items offered for release. One entry per section of the page.
 *
 * `effortDays` stays undefined until the effort is settled; the page then
 * shows "folgt". The licence is the one the item gets once it is freed.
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
  /** items of one family share a heading on the page and one nav entry */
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
   * demo ("dank …"), and the thank-you text shown under the demo
   */
  acknowledgement?: { stamp: string; text: string };
  status: ItemStatus;
};

export const statusLabel: Record<ItemStatus, string> = {
  developing: "in Entwicklung, noch nicht zu befreien",
  caged: "im cage",
  funding: "teilfinanziert, noch im cage",
  freed: "freigegeben, Teil von carma",
  inUse: "bei cismet im Einsatz",
};

export const items: ShowcaseItem[] = [
  {
    id: "carma-plan",
    title: "carmaPlan",
    lead: "Low-Poly-3D-Modelle für Planungsszenarien in der Karte: Camping, Baustelle, Spielplatz, Straße, Grün, Menschen und Fahrzeuge.",
    description: [
      "carmaPlan zeigt geplante Vorhaben als 3D-Szene in der Karte, bevor etwas gebaut wird: eine Baustelle, einen Parkplatz, einen Spielplatz oder einen Campingplatz. Grundlage ist ein Plandokument je Fläche. Es enthält den Umriss der Fläche, ihre Zufahrten, auf Wunsch ein Planbild, die Geländeformen und beliebig viele Szenarien. Ein Szenario ist eine Liste platzierter Objekte. Alle Szenarien eines Dokuments stehen auf demselben Gelände und lassen sich direkt vergleichen.",
      "Die Objekte stammen aus einem wachsenden Katalog mit derzeit 55 Modellen in sieben Gruppen: Menschen und Tiere, Fahrzeuge, Stadtmobiliar, Grün, Baustelle, Spielplatz und Camping. Modelldateien gibt es keine, three.js erzeugt jedes Modell aus Programmcode, im Low-Poly-Stil und in echtem Maßstab. Farbe, Haltung oder Variante lassen sich je Objekt einstellen. Licht und Sonnenschatten sind eingerechnet, ein ganzes Szenario wird mit einem einzigen Zeichenaufruf dargestellt.",
      "Das Gelände kommt aus dem DGM1, dem digitalen Geländemodell von NRW mit einem Meter Raster. Innerhalb der Fläche wird das 3D-Mesh ausgeschnitten und durch den geplanten Boden ersetzt. Ebenen mit Böschung, Rampen, Höhenlinien und Höhenpunkte formen ihn, Sperrflächen halten Objekte fern.",
      "Ein Szenario entsteht im Editor in sechs Schritten, von der Fläche über Gelände, Plan und Formen bis zu den Objekten. Aus einer Beschreibung in Worten stellt die Anwendung einen Auftrag für einen KI-Chat zusammen. Dessen Antwort wird übernommen und geprüft: Objekte außerhalb der Fläche oder in einer Sperrfläche fallen weg. Danach lassen sich die Objekte von Hand verschieben, drehen und ergänzen.",
      "Vorläufer war ein Modell für einen Campingplatz in Tholey: 48 Stellplätze auf fünf Terrassen an einem Hang von 2,5 Hektar, mit Tageszeiten bis zur Lagerfeuernacht und dem Rundflug, den das Video zeigt. carmaPlan ist noch in Entwicklung, die Modelle sind Entwürfe.",
      "Weil das Projekt noch nicht abgeschlossen ist, bewirkt eine Beteiligung an den Entwicklungskosten hier noch keinen Lizenzwechsel. Beim Aufwand steht deshalb ein „>“. Teilbeträge können trotzdem gerne schon beigesteuert werden.",
    ],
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
    effortDays: 35,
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
    funding: [{ by: "DigiTal Zwilling Wuppertal", days: 5.5 }],
    status: "funding",
  },
  {
    id: "flow-volume",
    group: "Strömungspartikel",
    title: "Freie 3D-Partikel",
    lead: "Die Partikel bewegen sich frei durch ein räumliches Windfeld, seitlich ebenso wie auf und ab.",
    description: [
      "Die Partikel bewegen sich durch ein dreidimensionales Windfeld. Das Feld enthält auch die senkrechte Komponente des Windes: Vor einem Gebäude steigt die Luft auf, dahinter sinkt sie wieder ab. Die Fließpartikel auf der Karte kennen nur eine Ebene, hier kommen die Höhen aus den Daten.",
      "Die Demo zeigt einen Testlauf des Stadtklimamodells PALM-4U rund um das Rathaus in Barmen: 1200 mal 1200 Meter in Zellen von 5 Metern, das Stundenmittel um 21 Uhr, die unteren 12 von 39 Schichten bis 60 Meter Höhe. Die Schichten folgen dem Gelände, Gebäude sind ausgespart. Der Datensatz ist ein Test und beschreibt keine gemessene Nacht. Ein Skript schreibt die Werte aus der NetCDF-Ausgabe des Modells in eine kompakte Binärdatei, hier gut 4 MB, die einmal geladen wird.",
      "Jeder Partikel bewegt sich mit dem Wind an seiner Stelle, zwischen den Zellen gemittelt. Gerät er in ein Gebäude, verlässt er das Modell oder steigt er oben hinaus, entsteht er an einer sichtbaren Stelle neu. Die Anzahl richtet sich nach der sichtbaren Bodenfläche und der dargestellten Höhe, höchstens 40.000. Die Farbe zeigt die Windgeschwindigkeit, wahlweise die Höhe über dem Boden.",
      "Gezeichnet wird mit WebGL2 im 3D-Raum der Karte, jede Spur in ihrer Höhe über dem Gelände. Gebäude, Gelände und das fotorealistische Mesh verdecken die Partikel dahinter. Ein schwacher Kasten zeigt den Raum des Modells auch dann, wenn die Partikel bei kleiner Zoomstufe ruhen. Die Anwendung kann ihn auswählen und auf ihn zoomen. Ohne WebGL2 erscheint das flache Feld.",
    ],
    path: "src/mapping-addons/FlowFieldParticles/createFlowVolumeLayer.ts",
    demo: { kind: "live", note: "Windfeld als Volumen über der Stadt" },
    license: "MIT",
    effortDays: 7.5,
    funding: [{ by: "DigiTal Zwilling Wuppertal", days: 4 }],
    status: "funding",
  },
  {
    id: "flow-debris",
    group: "Strömungspartikel",
    title: "Treibgut auf dem Abfluss",
    lead: "Schaum, Treibgut, Blätter, Luftblasen und Ölschlieren treiben auf dem abfließenden Regenwasser und werden um Hindernisse wie Autos herumgetragen.",
    description: [
      "Im fotorealistischen 3D-Mesh gehen die üblichen Fließpartikel unter. Eine Wasserfläche allein zeigt die Strömung aber auch nicht, und Wellen werfen nur bei Sonne Schatten, die bei Starkregen selten scheint. Darum sehen die Partikel hier aus wie das, was bei Starkregen im Wasser treibt: Schaum, Treibgut, Blätter, Luftblasen und Ölfilm. Wie die Fließpartikel zeigen sie Richtung und Tempo des Wassers.",
      "Grundlage ist die Starkregensimulation, also die maximale Wassertiefe und die Fließgeschwindigkeit, dazu das Geländemodell DGM1. Die Wasseroberfläche liegt um die maximale Tiefe über dem Gelände, die Partikel treiben mit der simulierten Geschwindigkeit auf ihr. Damit die Bewegung aus der Höhe zu sehen ist, laufen sie 1,8-mal so schnell. Der Weg des Wassers ändert sich dadurch nicht.",
      "Jede Art verhält sich anders. Schaumflocken zerplatzen nach und nach, Treibgut und Blätter drehen sich, Luftblasen gibt es nur auf schnellerem Wasser, Ölfilme nur auf langsamem, wo sie in Regenbogenfarben schillern. In Wirbeln, Senken und hinter Ecken altern die Partikel langsamer und sammeln sich dort. Bei schwächerem Regen sind es weniger.",
      "Parkende Autos kommen in der Simulation nicht vor, sie rechnet auf dem nackten Gelände. Das Modul erkennt sie im Mesh als Hindernisse von 0,4 bis 3 Meter Höhe auf nasser Fläche, die Partikel gleiten an ihnen entlang. Zustand und Bewegung der bis zu 65.536 Partikel rechnet die Grafikkarte, gezeichnet werden sie auf der Wasseroberfläche in der 3D-Szene der Karte.",
    ],
    path: "noch nicht in cage (carma, Zweig runoff-water-3d)",
    demo: {
      kind: "clip",
      src: treibgutMesh,
      caption:
        "Treibgut auf dem Abfluss im fotorealistischen Mesh, erster Stand vom 6. Dezember 2026",
    },
    license: "MIT",
    effortDays: 10,
    status: "developing",
  },
  {
    id: "wms-blend",
    title: "WMS-Überblendung",
    lead: "Die Zeitschritte einer WMS-Zeitreihe gehen weich ineinander über, auch zwischen zwei gelieferten Bildern.",
    description: [
      "Das Modul ist die Portierung der Zeitreihen-Überblendung aus der bisherigen Leaflet-Bibliothek für Umweltkarten (Starkregen, Hochwasser, Hitze) auf MapLibre GL. Zu jedem Zeitschritt gehört ein WMS-Bild, dazwischen liegen 20 Zwischenstufen. Der Schieberegler läuft in diesen Stufen, und das Bild blendet weich von einem Zeitschritt zum nächsten über.",
      "Je Zeitschritt wird ein Bild für den ganzen Ausschnitt geladen, keine Kacheln, denn für die Überblendung müssen zwei Bilder Pixel für Pixel dieselbe Fläche zeigen. Die Bilder sind auf jeder Achse 1,5-mal so groß wie der Ausschnitt, ein Verschieben innerhalb dieses Rands braucht keine neue Anfrage. Bis zu sechs Bilder laden gleichzeitig, die für die aktuelle Stellung des Reglers zuerst. Nach dem Zoomen oder einem weiteren Verschieben bleibt das alte Bild an seiner Stelle stehen, bis die neuen Bilder da sind. Die Karte wird also nicht leer.",
      "Die beiden Bilder werden in eine Zeichenfläche gemalt, jedes mit der Deckkraft, die zur Stellung des Reglers gehört. Die Kurve dafür ist die der Leaflet-Fassung: Zur Mitte einer Überblendung hin steigt die Summe der Deckkräfte etwas über 1, weil zwei halbdurchsichtige Bilder übereinander sonst dunkler wirken als jedes allein. Neu ist ein Ausgleich am Ruhepunkt, damit ein stehendes Bild genauso aussieht wie die normale Kartenebene.",
      "Regler, Wiedergabe und die Zeile in der Ebenenleiste stellt carma selbst, das ist offener Code. Im Ruhezustand zeigt carma eine gewöhnliche WMS-Kachelebene, die Überblendung übernimmt nur, solange die Zeitreihe läuft oder der Regler bewegt wird. Ohne dieses Modul springt der Regler von Zeitschritt zu Zeitschritt, es fehlt dann nur der weiche Übergang.",
      "Im Einsatz ist es für die Starkregenszenarien T50 und T100, zwei Stunden in 24 Schritten, und für die Tagesgänge der PALM-4U-Klimaindizes PET, gefühlte Temperatur und UTCI von 6 bis 20 Uhr. Die Demo oben zeigt den PET-Tagesgang rund um das Rathaus in Barmen.",
    ],
    path: "src/mapping-addons/WmsBlend",
    demo: { kind: "live", note: "Zeitreihe mit Zeitschieber" },
    license: "MIT",
    effortDays: 4.5,
    funding: [{ by: "DigiTal Zwilling Wuppertal", days: 3 }],
    status: "funding",
  },
  {
    id: "tilt-shift",
    title: "Tilt-Shift-Miniatur",
    lead: "Die 3D-Stadt wirkt wie ein Modell: Oben und unten im Bild wird sie unscharf, wie auf einem Foto mit Tilt-Shift-Objektiv.",
    description: [
      "Die Miniaturansicht lässt die 3D-Stadt wie ein Modell auf dem Tisch wirken. Ein waagerechter Streifen bleibt scharf, darüber und darunter nimmt die Unschärfe zu, wie bei einem Foto mit Tilt-Shift-Objektiv.",
      "Die Unschärfe macht der Browser. Über der Karte liegen schmale Streifen mit dem CSS-Filter backdrop-filter, die Karte selbst wird unverändert gezeichnet. Je Seite sind es vier Streifen übereinander, nach außen zeichnet jeder doppelt so stark weich wie der vorige. So wächst die Unschärfe stufenlos an. Eine einzelne weichgezeichnete Fläche würde nur zwischen scharf und verschwommen überblenden, und das sieht eher nach Dunst aus als nach einem Objektiv.",
      "Vier Werte bestimmen das Aussehen: die Lage des scharfen Streifens, seine Höhe, die Länge des Übergangs und die Stärke der Unschärfe, standardmäßig 8 Pixel am Rand. Der scharfe Streifen sitzt etwas unterhalb der Bildmitte, denn dort liegt bei geneigter Kamera der nahe Boden. Eine Anwendung legt die Werte in ihrer Konfiguration fest und kann einen Knopf zum Ein- und Ausschalten dazunehmen.",
      "Die Streifen stehen fest auf dem Bildschirm und wissen nichts von der Entfernung der Gebäude, sie folgen weder Neigung noch Zoom. Eine Unschärfe nach echter Tiefe bräuchte den Tiefenpuffer der Karte, und den gibt MapLibre nicht heraus. Die Ansicht gibt es nur in 3D.",
    ],
    path: "libraries/mapping/addons/src/addons/TiltShift",
    demo: {
      kind: "clip",
      video: true,
      src: "https://assets.cismet.de/cache/tiltshift-orbit-720p.mp4",
      caption:
        "Einmal um das Rathaus in Wuppertal-Barmen, im fotorealistischen 3D-Mesh",
    },
    license: "MIT",
    effortDays: 2.5,
    funding: [{ by: "DigiTal Zwilling Wuppertal", days: 2.5 }],
    acknowledgement: {
      stamp: "durch den DigiTal Zwilling Wuppertal",
      text: "Danke an den DigiTal Zwilling Wuppertal, der die 2,5 Personentage für die Entwicklung der Tilt-Shift-Miniatur übernommen hat. Das Modul steht damit allen unter MIT-Lizenz zur Verfügung.",
    },
    status: "freed",
  },
  {
    id: "i3s-reader",
    title: "I3S-Leser für 3D-Meshes",
    lead: "Karten von carma zeigen 3D-Meshes im ArcGIS-Format I3S, gelesen vom Dienst des Anbieters, als wären es 3D Tiles.",
    description: [
      "I3S ist das Format, in dem ArcGIS-Szenendienste 3D-Daten ausliefern, inzwischen ein OGC-Standard. Die Karten von carma zeichnen 3D-Meshes im Format 3D Tiles. Mit diesem Modul lesen sie auch ein 3D-Mesh im Format I3S 1.7 (Integrated Mesh) unmittelbar vom Dienst des Anbieters, ohne Umrechnung und ohne eigene Kopie der Daten. Der erste Dienst, für den es gebaut wurde, ist das landesweite 3D-Mesh von Geobasis NRW.",
      "Das Modul ist eine Erweiterung für die 3D-Tiles-Darstellung. Fragt die Karte die Adresse des Dienstes an, antwortet es mit einem 3D-Tiles-Baum, den es aus der Knotenstruktur des Dienstes erzeugt. Der Baum ist in Teile zerlegt, die Knotenlisten des Dienstes werden erst geladen, wenn die Kamera in ihre Nähe kommt. Die Detailstufen ergeben sich aus den Schwellwerten, die der Dienst je Knoten mitliefert.",
      "Für jeden Knoten baut der Browser ein glTF-Modell. Er entpackt die Draco-komprimierte Geometrie und rechnet die Koordinaten aus UTM in das erdzentrierte System um, das 3D Tiles erwartet. Die Skalierung der Koordinaten steht in den Metadaten der Draco-Daten, die der übliche Decoder nicht ausgibt; das Modul liest sie selbst aus. Die Textur des Knotens, JPEG oder PNG, wird unverändert übernommen. Licht und Schatten sind im Luftbild schon enthalten, darum wird das Mesh ohne eigene Beleuchtung gezeichnet.",
      "Voraussetzung ist ein Dienst in einem UTM-System (ETRS89 oder WGS84) mit Draco-komprimierter Geometrie. Andere I3S-Ebenen wie Gebäude oder Punktwolken liest das Modul nicht. Eigene Abhängigkeiten hat es keine: Den Draco-Decoder und die Netzwerkanfragen stellt die Anwendung.",
      "carma meldet das Modul als Format „i3s“ an. Ein Vektorstil trägt einen solchen Dienst dann wie jedes andere 3D-Mesh ein. Ohne das Modul wird ein Mesh in diesem Format nicht angezeigt.",
    ],
    path: "src/mapping-addons/I3sReader",
    demo: {
      kind: "carousel",
      slides: [
        {
          kind: "image",
          src: nrwMeshWuppertal,
          caption:
            "Das 3D-Mesh von Geobasis NRW über Wuppertal im Geoportal, gelesen mit dem I3S-Leser",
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
    lead: "Projektionsstudio für Stadtmodelle: Es kalibriert den Projektor und korrigiert die Projektion, damit Kartenebenen passgenau auf einem physischen Modell liegen.",
    description: [
      "carmaPM projiziert Karteninhalte auf ein gedrucktes Stadtmodell, so dass jeder Bildpunkt an der passenden Stelle des Modells landet. Das Modell des Wuppertaler Zoos ist im Maßstab 1:2000 gedruckt und gut 1,80 mal 1,00 Meter groß. Die Anwendung läuft als Desktop-Programm auf dem Rechner am Projektor.",
      "Die erste Fassung verzerrte das Bild in 2D über seine Ecken (affine Transformation). Das war weniger genau und taugte nur für Modelle mit geringen Höhenunterschieden. Die heutige bestimmt den Projektor selbst: Position, Ausrichtung, Brennweite und Objektivverschiebung, bezogen auf das Modell in Millimetern. Wird ein Modellteil ausgetauscht, ist keine neue Kalibrierung nötig.",
      "Die Einrichtung folgt fünf Schritten: Einrichten (3D-Modell, Kartenquelle und Projektor), Arbeitslicht zum Ausrichten und Scharfstellen, Kalibrieren, Prüfen und Live. Beim Kalibrieren fährt man mit einem Fadenkreuz nacheinander Passpunkte auf dem Modell an, beim Zoo sind es 24, ab sechs Punkten wird gerechnet. Bei sorgfältiger Arbeit liegt die Abweichung bei 0,5 bis 2 Pixeln. Beim Prüfen liegen die Kanten des 3D-Modells auf dem gedruckten Modell, so sieht man, ob beides zusammenpasst.",
      "Der Inhalt ist eine Webseite: das Geoportal in einer Ansicht ohne Bedienelemente, fest auf den Ausschnitt des Modells eingestellt. carmaPM nimmt sie mit bis zu 30 Bildern pro Sekunde auf und legt sie nach ihrer Lage in der Welt auf das Modell. Wände übernehmen die Farbe der Kante, auf der sie stehen. Andere Webkarten wie das Masterportal kommen ebenso in Frage: Es reicht eine fernsteuerbare Instanz ohne Bedienoberfläche.",
      "carmaPM ist dabei nur die Engine für Projektionskorrektur und Kalibrierung. Die Fernsteuerung vom Smartphone aus, mit Szenen, Hervorhebungen, Schattenwurf, Zeitreihen und einem Zeiger, gehört zu carma und ist dort schon enthalten.",
    ],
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
    license: "carmaPM Badge License 1.0",
    licenseNote:
      "Eigene Lizenz nach Vorbild der MIT-Lizenz, mit Pflicht zu einer Plakette „carmaPM“ am Modell oder am Projektor.",
    effortDays: 85,
    status: "caged",
  },
  {
    id: "map-arena",
    group: "Agenten",
    title: "Map-Arena",
    lead: "Trainingsumgebung, in der ein Agent einen Vektorkartenstil an ein vorhandenes Vorbild angleicht.",
    description: [
      "Zwei Karten stehen nebeneinander auf derselben Kameraposition: links das Vorbild, etwa ein WMS oder ein anderer Kartenstil, rechts der Kandidat. Ein Agent ändert den Vektorstil des Kandidaten so lange, bis beide Darstellungen gleich aussehen. Die Seite misst an festen Kartenausschnitten, wie ähnlich sich die beiden Bilder sind, und jeder Schritt landet in einer Git-Historie. Wer zuschaut, markiert Stellen auf der Karte, die der Agent als Nächstes angeht, und liest dort seine Antworten.",
    ],
    demo: {
      kind: "carousel",
      slides: [
        {
          kind: "image",
          src: arenaStyles,
          caption:
            "Vorbild und Kandidat am Rathaus Barmen, darunter die Messwerte und beide Stile",
        },
        {
          kind: "image",
          src: arenaDiff,
          caption: "Dieselbe Stelle mit den Abweichungen vom Vorbild in Rot",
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
    lead: "Lokale Arbeitsumgebung, in der viele Coding-Agenten gleichzeitig an unserer Software arbeiten.",
    description: [
      "Jeder Arbeitsbereich ist ein Ordner, jede Sitzung ein Agent mit eigenem Auftrag: Claude Code, Codex oder ein lokales Modell, auf Wunsch in einem eigenen Git-Worktree. Rückfragen, Freigaben und Planentscheidungen erscheinen als Karten; eine wartende Sitzung färbt sich gold und meldet sich mit einem Ton. Offene Punkte am Ende einer Antwort lassen sich mit einem Klick erledigen, auch direkt aus der Übersicht. Ruhende Sitzungen schlafen und laufen beim nächsten Auftrag weiter, und wird der Kontext voll, übergibt Legion an eine frische Sitzung.",
      "Neben jeder Sitzung liegt eine Seitenleiste mit Dateibaum und Diffs für jeden Arbeitsschritt, Terminals, Hintergrundprozessen wie Entwicklungsservern und Specula, einem eigenen Browser, den die Agenten steuern und den man live mitbedienen kann. Erzeugte Dateien und Links legen die Sitzungen in eine Ablage über dem Eingabefeld.",
      "Ein Arbeitsbereich kann zum Assistenten werden, mit Posteingang, geplanten Aufgaben und Aufgabenlisten. Legion läuft als Desktop-App auf dem eigenen Rechner und ist nach Kopplung per QR-Code auch vom Smartphone aus erreichbar.",
    ],
    license: "MIT",
    effortDays: 50,
    status: "inUse",
  },
  {
    id: "carma-ai",
    group: "Agenten",
    title: "carmaAI",
    lead: "Anbindung von KI-Assistenten an unsere Produkte, zuerst an das Geoportal.",
    description: [
      "carmaAI stellt einen MCP-Server bereit, über den ein KI-Assistent wie Claude das Geoportal bedient: Karten im Katalog suchen, Adressen und Orte finden, Sachdaten an einer Stelle abfragen, Kartenlinks erzeugen, Zusatzmodule starten sowie Workflows speichern und ausführen. Die Werkzeuge liegen in einer gemeinsamen Bibliothek, so dass weitere Zugänge dazukommen können, etwa ein Assistent direkt in der Anwendung.",
      "Im Beispiel soll der Assistent die letzte Wahl in Wuppertal nach Stadtbezirken aufbereiten. Er holt die Ergebnisse der Bezirksvertretungswahl 2025 und legt daraus eine eigene Ebene an: stärkste Partei als Flächenfarbe, Stimmenanteile als Kreisdiagramm je Bezirk, dazu eine Tabelle im Chat.",
    ],
    demo: {
      kind: "carousel",
      slides: [
        {
          kind: "image",
          src: aiFrage,
          caption: "Die Frage an den Assistenten, neben dem Geoportal",
        },
        {
          kind: "image",
          src: aiWahlEbene,
          caption:
            "Die Antwort: Bezirksvertretungswahl 2025 als eigene Ebene, mit Tabelle im Chat",
        },
      ],
    },
    license: "MIT",
    effortDays: 20,
    status: "developing",
  },
];
