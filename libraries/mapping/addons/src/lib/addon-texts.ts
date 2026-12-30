import type { AddonKind } from "./registry";

export type AddonText = {
  /** short German name */
  name: string;
  /** one line of German saying what the addon does on the page */
  description: string;
};

/**
 * German names and one-line descriptions, for an AI that lists the addons. A
 * record over every kind, so a new kind does not typecheck until it has a text.
 */
export const ADDON_TEXTS: Record<AddonKind, AddonText> = {
  map: {
    name: "Karte",
    description:
      "Die Karte selbst: Position, Flüge und die Startansicht (immer an).",
  },
  addonManager: {
    name: "Addon-Verwaltung",
    description:
      "Schaltet die Addons der Route ein und aus (nicht abschaltbar).",
  },
  attribution: {
    name: "Quellenangabe",
    description:
      "Zeigt die Quellen der sichtbaren Karten kurz unten rechts an.",
  },
  cameraRestriction: {
    name: "Kamerasperre",
    description:
      "Hält die Karte nach Norden ausgerichtet und flach, solange kein 3D-Layer aktiv ist.",
  },
  freeCamera: {
    name: "Freie Kamera",
    description: "Gibt Neigen und Drehen der Karte frei.",
  },
  comparingControl: {
    name: "Vergleichsschalter",
    description:
      "Schaltet den Layer-Vergleich ein: die obersten zwei Layer, je einer pro Seite.",
  },
  comparing: {
    name: "Gespeicherter Vergleich",
    description:
      "Startet einen als Karteninhalt gespeicherten Layer-Vergleich wieder.",
  },
  compareSwipe: {
    name: "Vergleich mit Wischer",
    description:
      "Teilt die Karte in zwei Hälften mit einem verschiebbaren Trenner.",
  },
  compareArena: {
    name: "Vergleich in Fenstern",
    description:
      "Zeigt bis zu vier Karten nebeneinander, jede mit eigenen Layern.",
  },
  compareSpyglass: {
    name: "Vergleich mit Lupe",
    description:
      "Zeigt den zweiten Layer in einem Kreis, den man über die Karte zieht.",
  },
  annotationOverlay: {
    name: "Anmerkungen",
    description: "Legt Anmerkungen über die Karte und erlaubt, neue zu setzen.",
  },
  annotationControl: {
    name: "Anmerkungen: Bedienung",
    description: "Schaltfläche des Anmerkungsmodus; braucht die Anmerkungen.",
  },
  gazetteerSource: {
    name: "Ortsdaten-Quelle",
    description: "Stellt die Orte für die Ortssuche bereit.",
  },
  highlightFromFilter: {
    name: "Hervorhebung aus Filter",
    description: "Hebt die Objekte hervor, die ein Filter auswählt.",
  },
  mapRelay: {
    name: "Kartenrelais",
    description:
      "Gibt Karte und Auswahl an eine Präsentation weiter (carmaPM).",
  },
  outlet: {
    name: "Ausgabe",
    description:
      "Zeigt die Show des Präsentierenden auf der Karte; braucht das Kartenrelais.",
  },
  relayFollower: {
    name: "Relay-Folger",
    description:
      "Folgt einer laufenden Show über ?relay=<Code>; braucht das Kartenrelais.",
  },
  showScenes: {
    name: "Show-Szenen",
    description: "Zeigt die Szenen einer Show an.",
  },
  spotHighlights: {
    name: "Spot-Hervorhebungen",
    description: "Hebt die Spots einer Show auf der Karte hervor.",
  },
  gazetteerMode: {
    name: "Ortssuche-Modus",
    description: "Schaltet den Modus der Ortssuche ein.",
  },
  homeOverride: {
    name: "Startansicht",
    description: "Überschreibt die Startansicht der Karte.",
  },
  nearestFeature: {
    name: "Nächstes Objekt",
    description:
      "Sucht das nächste Objekt zum Ursprung; braucht eine Kategorie.",
  },
  nearestFeatureApotheken: {
    name: "Nächste Apotheken",
    description: "Liefert die Apotheken als Kategorie für das nächste Objekt.",
  },
  nearestFeatureBahnhoefe: {
    name: "Nächste Bahnhöfe",
    description: "Liefert die Bahnhöfe als Kategorie für das nächste Objekt.",
  },
  nearestFeatureKrankenhaeuser: {
    name: "Nächste Krankenhäuser",
    description:
      "Liefert die Krankenhäuser als Kategorie für das nächste Objekt.",
  },
  originSearch: {
    name: "Ursprungssuche",
    description:
      "Setzt den Ursprung per Adresssuche, von dem aus Objekte gesucht werden.",
  },
  routeModePicker: {
    name: "Verkehrsmittelwahl",
    description:
      "Wählt, ob Routen zu Fuß, mit dem Rad oder mit dem Auto berechnet werden.",
  },
  routing: {
    name: "Navigation",
    description:
      "Führt mit Karte und Abbiegehinweisen entlang der gewählten Route.",
  },
  locationSimulator: {
    name: "Standort-Simulator",
    description:
      "Täuscht zum Testen einen Standort vor (nur in der Entwicklung).",
  },
  routeScenarios: {
    name: "Testrouten",
    description:
      "Feste Routen zum Testen der Navigation (nur in der Entwicklung).",
  },
  routeToPoint: {
    name: "Route hierher",
    description:
      "Langes Drücken auf die Karte bietet eine Route vom Standort dorthin an.",
  },
  vectorHighlight: {
    name: "Objekt-Hervorhebung",
    description: "Markiert Vektorobjekte, die man im Zeichenmodus auswählt.",
  },
  vectorHighlightControl: {
    name: "Hervorhebung: Schalter",
    description:
      "Schaltfläche des Hervorhebungsmodus; braucht die Objekt-Hervorhebung.",
  },
  vectorHighlightDebug: {
    name: "Hervorhebung: Diagnose",
    description: "Diagnosefenster der Objekt-Hervorhebung.",
  },
  layerVisibility: {
    name: "Layer-Sichtbarkeit",
    description:
      "Schaltet einzelne Layer an und aus; je Layer über den Layer-Button.",
  },
  libreTerrain: {
    name: "Gelände",
    description: "Schaltet das Gelände ein, solange die Kamera frei ist.",
  },
  mapStyle3d: {
    name: "3D-Kartenstil",
    description:
      "Legt Kartenstil und schwebende Beschriftung auf die gemeinsame 3D-Szene.",
  },
  shadowSimulation: {
    name: "Schattensimulation",
    description: "Berechnet Schatten für ein gewähltes Datum und eine Uhrzeit.",
  },
  measurement3d: {
    name: "3D-Messung",
    description:
      "Misst auf dem 3D-Mesh und auf Tilesets, solange davon etwas auf der Karte liegt.",
  },
  shadowTexture: {
    name: "Schatten-Textur",
    description: "Zeigt die Schatten als Textur im Sekundärfenster.",
  },
  modelCollection: {
    name: "Modellsammlung",
    description: "Zeigt eine Sammlung von 3D-Modellen im Sekundärfenster.",
  },
  tiltedModels: {
    name: "3D-Modelle bei Neigung",
    description:
      "Zeigt 3D-Modelle statt Grundrisse, sobald die Karte geneigt ist.",
  },
  infoBoxZoomImage: {
    name: "Bild im Infofenster vergrößern",
    description: "Lässt das Bild im Infofenster eines Objekts vergrößern.",
  },
  visibleFeatureStatsSource: {
    name: "Statistik sichtbarer Objekte: Quelle",
    description: "Zählt die Objekte im sichtbaren Kartenausschnitt.",
  },
  visibleFeatureStatsPanel: {
    name: "Statistik sichtbarer Objekte: Anzeige",
    description:
      "Zeigt die Statistik der sichtbaren Objekte; braucht die Quelle.",
  },
  timeSlider: {
    name: "Zeitschieber",
    description: "Blendet eine Zeitreihe per Schieber durch.",
  },
  flowField: {
    name: "Strömungsfeld",
    description: "Animiert Partikel entlang eines Strömungsfeldes.",
  },
  vehicleAnimation: {
    name: "Fahrzeug-Animation",
    description: "Animiert Fahrzeuge auf ihrer Strecke.",
  },
  floodSimulation: {
    name: "Überflutungssimulation",
    description: "Zeigt eine Überflutungssimulation auf der Karte.",
  },
  obliqueViewer: {
    name: "Schrägluftbilder",
    description:
      "Zeigt das Schrägluftbild zur Kartenmitte mit Vorschau; nur in der 3D-Ansicht sinnvoll.",
  },
  sitePlanGeoref: {
    name: "Lagepläne georeferenzieren",
    description:
      "Öffnet einen auf die Karte gezogenen Lageplan zur Auswahl des Kartenausschnitts und legt diesen beim Flurstück aus dem Dateinamen auf die Karte, einzupassen von Hand oder mit Passpunkten; Passpunkte, Deckkraft, Maßstab, Drehung, Fixieren und Entfernen über den Layer-Button; Hinweise, Download der Georeferenz und Speichern als JPEG, das beim nächsten Ablegen wieder an seinen Platz kommt, in der Infobox; nur in der 2D-Ansicht.",
  },
  trafficAnimation: {
    name: "Verkehrs-Animation",
    description: "Animiert den Verkehr auf dem Straßennetz.",
  },
  zoomToExtent: {
    name: "Auf Ausdehnung zoomen",
    description:
      "Zoomt auf die Ausdehnung eines Layers; je Layer über den Layer-Button.",
  },
  cameraOrbit: {
    name: "Kamera kreisen lassen",
    description:
      "Lässt die 3D-Kamera um die Kartenmitte kreisen; Start und Stopp mit zweimal O.",
  },
  tiltShift: {
    name: "Miniatureffekt",
    description:
      "Lässt die 3D-Ansicht wie eine Modellaufnahme aussehen: scharfer Streifen, Rest unscharf.",
  },
  tiltShiftControl: {
    name: "Miniatureffekt: Schalter",
    description:
      "Schaltfläche, die den Miniatureffekt in der 3D-Ansicht an- und ausschaltet.",
  },
  alwaysOnTop: {
    name: "Immer oben",
    description: "Hält einen Layer über den anderen; wird je Layer gesetzt.",
  },
  switchOn: {
    name: "Layer einschalten",
    description: "Schaltet einen Layer beim Laden ein; wird je Layer gesetzt.",
  },
  conditionalLayer: {
    name: "Bedingter Layer",
    description:
      "Zeigt einen Layer nur unter einer Bedingung; wird je Layer gesetzt.",
  },
  cageIndicatorBadge: {
    name: "Cage-Kennzeichen",
    description: "Zeigt an, dass die Cage-Erweiterungen eingebunden sind.",
  },
  assistantBridge: {
    name: "Assistenten-Brücke",
    description:
      "Verbindet die Seite mit einem Assistenten, solange ?assistant in der Adresse steht.",
  },
  measurementsApi: {
    name: "Messungen per Programm",
    description:
      "Lässt Programme und den Assistenten Messungen lesen, zeichnen und löschen.",
  },
  dataLayersApi: {
    name: "Eigene Layer per Programm",
    description:
      "Lässt Programme und den Assistenten eigene Layer auf die Karte legen.",
  },
  featureKeyboardNav: {
    name: "Navigation mit Pfeiltasten",
    description:
      "Wählt mit den Pfeiltasten das nächste Objekt in der gedrückten Richtung aus.",
  },
};
