import type {
  LayerInfo,
  LayerMap,
  NamedLayers,
} from "@carma-appframeworks/portals";
import type { Availability } from "@carma-commons/utils";

import { MapStyleKeys } from "../constants/MapStyleKeys";
import { stadtplanStyleUrl } from "./stadtplanStyles";

/*
 * The background as declared: types and the plain geoportal's own categories,
 * base maps and services. Deliberately free of any availability or route
 * import so `availability.ts` can read the declared feature flags from here;
 * the resolved, route- and availability-aware config is `backgroundConfig`.
 */

/** info panel texts in 3D */
export type Description3d = { inhalt: string; eignung: string };

/** one choice of a category in the maplibre 3D mode: a base map and its models */
export type Libre3dOption = {
  /** layerMap id of the base map under the 3D styles; omitted: none */
  base?: string;
  /** label in the switch, defaults to the base map's title */
  title?: string;
  /**
   * vector style urls drawn over the base map, bottom first; a style's
   * `carmaConf["3d"]` brings the tileset (LoD2, mesh, ...)
   */
  styles: string[];
  /** drawn instead of `styles` while the shadow simulation runs */
  shadowStyles?: string[];
  /**
   * the styles' lighting is baked: their building colours are precomputed
   * light, their other layers precomputed shadows. Under the shadow
   * simulation the buildings are drawn as white lit clay and the other layers
   * are hidden, so the same building set serves both views.
   */
  bakedLighting?: boolean;
  /** the models' opacity until the visitor moves their slider, 0 to 1 */
  opacity?: number;
  /** replaces the category's `description3d`, e.g. for other buildings */
  description3d?: Description3d;
  /**
   * the models cover the base map (a mesh): the one opacity slider drives
   * them instead of offering a second one for the hidden base map
   */
  coversBase?: boolean;
  /**
   * what the styles show, as `carmaConf.semanticIdentifier` names it in a
   * style. A drawn layer that shows the same thing city-wide replaces them,
   * one that covers a part of the city (`carmaConf.semanticFootprint`) cuts
   * its area out of them; else both models stand in the same place and
   * flicker into each other.
   */
  semanticIdentifier?: string;
};

/**
 * One background category, i.e. one button of the map switch. Its `id` is at
 * the same time the map style key (the `mapStyle` hash param) and the `id` of
 * the store's `backgroundLayer`, so switching the category is switching the
 * style.
 */
export type BackgroundCategory = {
  /** category id; doubles as the map style key and as backgroundLayer.id */
  id: string;
  /** navbar / selection button label in 2D */
  title: string;
  /** label in 3D */
  title3d?: string;
  /** info panel texts in 3D */
  description3d?: Description3d;
  /**
   * what the maplibre 3D mode draws for this category in place of the 2D
   * base map; the first is the default, more than one become radios in the
   * switch. Without it the category keeps its 2D base map in 3D.
   */
  libre3d?: Libre3dOption[];
  /** ids into layerMap, in display order */
  entries: string[];
  /** defaults to entries[0] */
  defaultEntry?: string;
  /**
   * where this category is offered; omitted means everywhere. Single base
   * maps are gated on their layerMap entry instead.
   */
  availability?: Availability;
};

export type BackgroundConfig = {
  categories: BackgroundCategory[];
  defaultCategory: string;
  /** base map definitions the category entries reference */
  layerMap: LayerMap;
  /**
   * service definitions the layer strings reference, on top of the shared
   * `defaultLayerConf.namedLayers`
   */
  namedLayers?: NamedLayers;
};

/**
 * What a Fachzwilling route may change about the background. Everything is
 * optional and merged over the app-wide config:
 * - `categories` replaces the whole list (a route that wants a single "Karte"
 *   button with two base maps lists exactly that)
 * - `defaultCategory` must be one of the resulting categories, otherwise the
 *   app-wide default (if still present) or the first category is used
 * - `layerMap` is merged per entry: a partial entry overrides the fields it
 *   names on the app-wide base map of the same id, a new id needs at least
 *   `title` and `layers`; `layerType` defaults to "wmts"
 * - `namedLayers` adds service definitions for the layer strings
 * - an `availability` on a base map or category (deployments, feature flag)
 *   restricts where it is offered. A flag named only here (or in the app-wide
 *   config) resolves like one on an addon: default off, switched on with
 *   `ff=<name>` in the url hash, no entry in featureFlags.ts needed.
 */
export type BackgroundConfigOverride = {
  categories?: BackgroundCategory[];
  defaultCategory?: string;
  layerMap?: Record<string, Partial<LayerInfo>>;
  namedLayers?: NamedLayers;
};

const LOD2_3D_HELL_STYLE =
  "https://tiles.cismet.de/lod2_3d_hell/lod2-3d-hell.style.json";
/**
 * The 2024 mesh with Draco geometry and KTX2 textures. The uncompressed one
 * stays online at tiles.cismet.de/mesh2024 (source: tiling pipeline
 * `_in/mesh2024_ktx2`).
 */
const MESH_2024_STYLE = "https://tiles.cismet.de/mesh2024_ktx2/style.json";
/**
 * The statewide NRW mesh, streamed live from the Geobasis NRW I3S service by
 * the caged reader (source: tiling pipeline `_in/nrw_mesh3d`).
 */
const NRW_MESH_3D_STYLE = "https://tiles.cismet.de/nrw_mesh3d/style.json";

/**
 * The NRW mesh without the area the 2024 mesh covers: the style declares the
 * 2024 footprint as a GeoJSON source and cuts its tileset outside of it, 8 m
 * overlap included (`carmaConf["3d"].cutout`, source: tiling pipeline
 * `_in/nrw_mesh3d/umland.style.json`).
 */
const NRW_MESH_3D_UMLAND_STYLE =
  "https://tiles.cismet.de/nrw_mesh3d/umland.style.json";
/**
 * The city boundary as a wall on the terrain in 3D (`carma:meshLine: "wall"`
 * on its line layer, source: tiling pipeline `_in/stadtgebiet_3d`).
 */
const STADTGRENZE_WAND_STYLE =
  "https://tiles.cismet.de/stadtgebiet_3d/style.json";

/** what holds for every 3D mesh, ahead of each mesh's own notes */
const MESH_EIGNUNG_ALLGEMEIN = `Ein 3D-Mesh wird automatisiert aus Senkrecht- und Schrägluftbildern erzeugt, die bei derselben Befliegung erstellt wurden. Dabei wird aus den Bilddaten ein digitales Oberflächenmodell in Form eines Dreiecksnetzes berechnet, auf das die Bilder projiziert werden. Solche Modelle können Fehler und Lücken enthalten, vor allem dort, wo verschiedene Ebenen übereinander liegen, wie zum Beispiel bei den Schwebebahnhöfen. Ein 3D-Mesh strebt eine fotorealistische Darstellung der Situation an. Es eignet sich daher immer dann, wenn Anschaulichkeit, einfache Orientierung und schnelles Wiedererkennen der Örtlichkeit benötigt werden.`;

/** the app-wide base maps of the plain geoportal */
export const geoportalLayerMap: LayerMap = {
  luftbild: {
    title: "Luftbildkarte 03/24",
    layers:
      "stadtplan_ohne_schrift@100|trueOrtho2024Alternative@75|stadtplan_nur_symbole_und_text@100",
    description: `Luftbildkarte (aus True Orthofoto 03/24) © Stadt Wuppertal, GeoBasis-DE / BKG, OpenStreetMap contributors`,
    inhalt: `<span>(1) Kartendienst (WMS) der Stadt Wuppertal. Datengrundlage:
               True Orthofoto aus Bildflügen vom 14.03. und 17.03.2024, hergestellt durch Aerowest
              GmbH/Dortmund, Bodenauflösung 3 cm.
              (True Orthofoto: Aus Luftbildern mit hoher Längs- und Querüberdeckung
              in einem automatisierten Bildverarbeitungsprozess
              berechnetes Bild in Parallelprojektion, also ohne Gebäudeverkippung und sichttote Bereiche.) © Stadt Wuppertal (</span>
              <a class="remove-margins" href="https://www.wuppertal.de/geoportal/Nutzungsbedingungen/NB-GDIKOM-C_Geodaten.pdf">NB-GDIKOM C</a>
              <span>). (2) Vektorkarte Stadtplan, darunter ohne Schrift, darüber nur Schrift und Symbole, gehostet von der cismet GmbH für die Stadt Wuppertal. Details s. Hintergrundkarte Stadtplan.</span>`,
    eignung: `Luftbildkarten eignen sich wegen ihrer Anschaulichkeit und ihres Inhaltsreichtums vor allem für Detailbetrachtungen. Durch die Verwendung eines "True Orthofotos" ist die passgenaue Überlagerung mit grundrisstreuen Kartenebenen möglich. Die Luftbildkarte 03/24 basiert auf einer von der Stadt Wuppertal beauftragten Befliegung vor dem Einsetzen der Belaubung (Winterbefliegung). Die Straßenbereiche sind daher vollständig sichtbar, während die Grünbereiche nicht gut zu interpretieren sind. Aktualität: Wuppertal lässt in einem Turnus von 2 Jahren Bildflüge durchführen. Die dargestellte Situation, z. B. bezüglich des Gebäudebestandes, kann daher bis zu 2,5 Jahre alt sein.`,
  },
  luftbild25: {
    title: "Luftbildkarte 06/25",
    layers:
      "stadtplan_ohne_schrift@100|trueOrtho2025@75|stadtplan_nur_symbole_und_text@100",
    description: `Luftbildkarte (aus True Orthofoto 06/25) © Geobasis NRW, GeoBasis-DE / BKG, OpenStreetMap contributors, Stadt Wuppertal`,
    inhalt: `<span>(1) Kartendienst (WMS) des Landes NRW, gehostet von IT.NRW. Datengrundlage: True Orthofoto weit überwiegend aus einem Bildflug vom 20. Juni 2025, Bodenauflösung 10 cm. Der überwiegende südliche Teil von Sudberg sowie der östliche Teil von Herbringhausen wurden am 02. Juli 2025 beflogen. Beide Bildflüge wurden im Auftrag von Geobasis NRW durch die GeoFly GmbH/Magdeburg durchgeführt. In kleineren Randbereichen von Nächstebreck-Ost (Nordosten), Dönberg (Norden), Beyenburg-Mitte (Osten) und Herbringhausen (Norden) stammen die Aufnahmen aus einem Bildflug vom 08. März 2025, durchgeführt im Auftrag von Geobasis NRW durch die ILV-Fernerkundung GmbH/Berlin. (True Orthofoto: Aus Luftbildern mit hoher Längs- und Querüberdeckung in einem automatisierten Bildverarbeitungsprozess berechnetes Bild in Parallelprojektion, also ohne Gebäudeverkippung und sichttote Bereiche.) © Geobasis NRW (</span>
              <a class="remove-margins" href="https://www.govdata.de/dl-de/zero-2-0">dl-zero-de/2.0</a>
              <span>). (2) Vektorkarte Stadtplan, darunter ohne Schrift, darüber nur Schrift und Symbole, gehostet von der cismet GmbH für die Stadt Wuppertal. Details s. Hintergrundkarte Stadtplan.</span>`,
    eignung: `Luftbildkarten eignen sich wegen ihrer Anschaulichkeit und ihres Inhaltsreichtums vor allem für Detailbetrachtungen. Durch die Verwendung eines "True Orthofotos" ist die passgenaue Überlagerung mit grundrisstreuen Kartenebenen möglich. Die Luftbildkarte 06/25 basiert weit überwiegend auf einer vom Land NRW (Geobasis NRW) beauftragten Befliegung bei voller Belaubung (Sommerbefliegung). Lediglich einige kleine Randbereiche wurden bereits im März ohne Belaubung aufgenommen. In den Sommeraufnahmen sind Straßenbereiche teilweise durch Baumkronen verdeckt, während die Grünbereiche anschaulich und gut zu interpretieren sind. Aktualität: Geobasis NRW lässt das Stadtgebiet alle zwei Jahre befliegen, abwechselnd im Frühjahr und Sommer. Neue Sommeraufnahmen stehen somit im Regelfall alle vier Jahre zur Verfügung. Die dargestellte Situation, z. B. bezüglich des Gebäudebestandes, kann bis zur nächsten Aktualisierung daher rund 4,5 Jahre zurückliegen.`,
  },
  stadtplan: {
    title: "Stadtplan",
    layers: "stadtplan_vector@90",
    description: `Stadtplan (Vektor) © GeoBasis-DE / BKG, OpenStreetMap contributors, Stadt Wuppertal`,
    inhalt: `<span>Vektorkarte im Aussehen des RVR-Stadtplans, gehostet von der</span>
              <a href="https://cismet.de/" target="_blank" rel="noopener noreferrer">cismet GmbH</a>
              <span>für die Stadt Wuppertal. Datengrundlagen:</span>
              <a href="https://basemap.de/web-vektor/">basemap.de Web Vektor</a>
              <span>des Bundesamtes für Kartographie und Geodäsie (© GeoBasis-DE / BKG,</span>
              <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a><span>, verändert), OpenStreetMap im Schema von</span>
              <a href="https://shortbread-tiles.org/" target="_blank" rel="noopener noreferrer">Shortbread</a>
              <span>(©</span>
              <a href="https://www.opendatacommons.org/licenses/odbl/1.0/" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a><span>) und ALKIS-Daten der Stadt Wuppertal.</span>`,
    eignung: `Der Stadtplan ist der am einfachsten und sichersten interpretierbare Kartenhintergrund, weil er an den von Stadtplänen geprägten Sehgewohnheiten von Kartennutzerinnen und -nutzern anschließt. Durch die schrittweise Reduzierung des Karteninhalts bei kleiner werdenden Maßstäben eignet sich der Stadtplan als Hintergrund für beliebige Maßstäbe.`,
  },
  gelaende: {
    title: "Reliefkarte",
    layers: "basemap_relief@40",
    description: `Reliefkarte (basemap.de Web Vektor) © GeoBasis-DE / BKG (2024)`,
    inhalt: `<span>Mapbox-konformer Vector-Tiles-Kartendienst</span>
              <a href="https://basemap.de/web-vektor/">basemap.de Web Vektor</a>
              <span>des Bundesamtes für Kartographie und Geodäsie (BKG), Kartenstil "Relief". © GeoBasis-DE /</span>
              <a href="https://www.bkg.bund.de/">BKG</a>
              <span>(2024)</span>
              <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>`,
    eignung: `Mit diesem Kartenhintergrund wird durch eine Geländeschummerung und Höhenlinien ein plastischer Geländeeindruck erzeugt. Er eignet sich damit in beliebigen Maßstäben für Karten, bei denen die Geländeform wichtig ist, z. B. zu Radwegen oder zum Regenwasserabfluss. "Reliefkarte" basiert auf Vektor-Kacheln und ist dadurch die Hintergrundkarte mit der kürzesten Ladezeit. Der Gebäudebestand wird jährlich aktualisiert, hat also keine Spitzenaktualität.`,
  },
  amtlich: {
    title: "Amtliche Basiskarte",
    layers: "amtlichBasiskarte@90",
    description: `Amtliche Basiskarte (Stadtgrundkarte / ABK) © Stadt Wuppertal`,
    inhalt: `<span>Kartendienst (WMS) der Stadt Wuppertal. Datengrundlage: Amtliche Basiskarte ABK, farbige Ausprägung, wöchentlich in einem automatisierten Prozess aus dem Fachverfahren ALKIS des Liegenschaftskatasters abgeleitet. © Stadt Wuppertal (</span>
              <a class="remove-margins" href="https://www.govdata.de/dl-de/zero-2-0">Datenlizenz Deutschland - Zero - Version 2.0</a>
              <span>).</span>`,
    eignung: `Die Amtliche Basiskarte ABK ist ein Kartenprodukt, das aus dem Amtlichen Liegenschaftskatasterinformationssystem ALKIS abgeleitet ist. Neben einer detaillierten Darstellung der Gebäude werden daher auch die Grundstücksgrenzen dargestellt. Damit eignet sich die ABK insbesondere als Hintergrund für gebäude- und grundstücksbezogene Fachdaten sowie planungsrechtliche Darstellungen. Aktualität: der Gebäudebestand ist durch die wöchentliche Ableitung der Karten aus dem ALKIS-Datenbestand sehr aktuell. Die Identifikation der Gebäude ist mit etwas Aufwand verbunden, da nur ausgewählte Hausnummern dargestellt werden.`,
  },
  osm: {
    title: "OpenStreetMap",
    layers: "osm_shortbread@100",
    description: `OpenStreetMap (Shortbread)`,
    inhalt: `<span>Mapbox-konformer Vector-Tiles-Kartendienst auf Grundlage der OSM, gehostet von der</span>
              <a href="https://cismet.de/" target="_blank" rel="noopener noreferrer">cismet GmbH</a>
              <span>für die Stadt Wuppertal. Primäre Datenquelle: PBF-Daten der OSM für Deutschland, bereitgestellt von der Geofabrik GmbH unter der</span>
              <a href="https://opendatacommons.org/licenses/odbl/index.html" target="_blank" rel="noopener noreferrer">Open Database License 1.0</a>
              <span>(ODbL), mindestens wöchentlich auf Seiten der cismet aktualisiert. Ableitung des Vector-Tilesets im Schema von</span>
              <a href="https://shortbread-tiles.org/" target="_blank" rel="noopener noreferrer">Shortbread</a>
              <span>(frei unter der</span>
              <a href="https://shortbread-tiles.org/copyright/CC0-1.0-LICENSE.txt" target="_blank" rel="noopener noreferrer">CC-0</a><span>) durch cismet GmbH, ebenso Style-Definition in Anlehnung an OSM Bright von</span>
              <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a><span>. © </span>
              <a href="https://www.opendatacommons.org/licenses/odbl/1.0/" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>`,
    eignung: `<span>Die OpenStreetMap (OSM) ist eine von Freiwilligen ("OSM Contributors") gepflegte, weltweit verfügbare Karte mit einem breiten Inhaltsspektrum von Straßen und Wegen über Gebäude bis hin zu Points of Interest. Wuppertal trägt mit dem Team</span>
              <a href="https://www.wuppertal.de/vv/oe/102370100000259433.php" target="_blank" rel="noopener noreferrer">Stadtkartographie</a>
              <span>zur OSM bei. Durch die schrittweise Reduzierung des Karteninhalts bei kleiner werdenden Maßstäben eignet sich OSM als Hintergrund für beliebige Maßstäbe. Als unbürokratisches Community-Projekt wird die OSM oftmals schneller aktualisiert als die amtlichen Geobasisdaten. Aktualität und Vollständigkeit sind jedoch tendenziell unzuverlässig, sie hängen von der Aktivität der OSM-Community vor Ort ab. Die OSM-Gebäudegeometrien sind zu einem großen Teil nicht mit vermessungstechnischer Genauigkeit erfasst. Sie weichen daher vom Gebäudenachweis im Liegenschaftskataster und anderen darauf aufbauenden amtlichen Karten ab.</span>`,
  },
  // 3D-only base maps (libre3d)
  grundkarteHell: {
    title: "Grundkarte",
    layers: "grundkarte_hell@100",
    description: "Grundkarte (hell)",
  },
  alkisStrassenRvr: {
    title: "Grundkarte RVR Farben",
    layers: "alkis_strassen_rvr@100",
    description: "Grundkarte RVR Farben",
  },
};

/** the plain geoportal's background: the categories of the map switch */
export const geoportalBackgroundConfig: BackgroundConfig = {
  defaultCategory: MapStyleKeys.TOPO,
  layerMap: geoportalLayerMap,
  namedLayers: {
    // TECH-DEBT(2027-01-20): the three stadtplan_* entries belong to the
    // stadtplanX trial, see stadtplanStyles.ts
    stadtplan_vector: {
      type: "vector",
      style: stadtplanStyleUrl("style.json"),
    },
    stadtplan_nacht: {
      type: "vector",
      style: stadtplanStyleUrl("nacht_grau.style.json"),
    },
    stadtplan_ohne_schrift: {
      type: "vector",
      style: stadtplanStyleUrl("ohne_schrift.style.json"),
    },
    grundkarte_hell: {
      type: "vector",
      style: "https://tiles.cismet.de/grundkarte_hell/style.json",
    },
    alkis_strassen_rvr: {
      type: "vector",
      style: "https://tiles.cismet.de/alkis_strassen_rvr/style.json",
    },
  },
  categories: [
    {
      id: MapStyleKeys.TOPO,
      title: "Karte",
      title3d: "LoD2-Gebäude (NRW)",
      description3d: {
        inhalt: `Ausschnitt des für ganz Nordrhein-Westfalen vorliegenden 3D-Gebäudemodells der Landesvermessung NRW (Geobasis NRW) in der inhaltlichen Ausbaustufe "Level of Detail 2 (LoD2)".`,
        eignung: `Ein 3D-Gebäudemodell in der Ausbaustufe "Level of Detail 2 (LoD2)" umfasst einfache Gebäudeformen mit standardisierten Dachformen. Ein solches Modell strebt eine abstrahierte, also nicht realistisch wirkende Darstellung der Gebäudesituation an. Es eignet sich dann als Grundlage, wenn die Gebäude aufgrund ihrer Eigenschaften thematisch dargestellt werden sollen (z. B. unterschiedliche Einfärbung von öffentlichen und privaten Gebäuden). Als Datenquelle für die die Gebäudehöhen dienen die Ergebnisdaten von Laserscanner-Befliegungen, die das Land NRW regelmäßig für Teilbereiche der Landesfläche durchführt, für Wuppertal zuletzt im Jahr 2020.`,
      },
      libre3d: [
        {
          base: "grundkarteHell",
          styles: [LOD2_3D_HELL_STYLE],
          bakedLighting: true,
          semanticIdentifier: "lod2",
          opacity: 0.9,
        },
        {
          base: "alkisStrassenRvr",
          styles: [LOD2_3D_HELL_STYLE],
          bakedLighting: true,
          semanticIdentifier: "lod2",
          opacity: 0.9,
        },
      ],
      entries: ["stadtplan", "osm", "gelaende", "amtlich"],
    },
    {
      id: MapStyleKeys.AERIAL,
      title: "Luftbild",
      title3d: "3D-Mesh",
      description3d: {
        inhalt: `3D-Mesh, berechnet auf der Grundlage von Senkrecht- und Schrägluftbildern aus Bildflügen der Firma Aerowest GmbH/Dortmund vom 14.03. und 17.03.2024, hergestellt durch Aerowest GmbH/Dortmund, Bodenauflösung des Ausgangsbildmaterials 3 cm.`,
        eignung: `${MESH_EIGNUNG_ALLGEMEIN} Das 3D-Mesh 03/2024 basiert auf einer von der Stadt Wuppertal beauftragten Befliegung vor dem Einsetzen der Belaubung (Winterbefliegung). Die Straßenbereiche sind daher vollständig sichtbar, während die Grünbereiche nicht gut zu interpretieren sind. Aktualität: Wuppertal lässt in einem Turnus von 2 Jahren Bildflüge durchführen. Die dargestellte Situation, z. B. bezüglich des Gebäudebestandes, kann daher bis zu 2,5 Jahre alt sein.`,
      },
      libre3d: [
        {
          // the whole 2024 mesh, the NRW mesh only where the 2024 mesh has no
          // data. No base map: the mesh is the ground, a vector map below it
          // only leaked its street names onto the mesh through the shadow drape
          title: "Wuppertal 03/24*",
          styles: [
            MESH_2024_STYLE,
            NRW_MESH_3D_UMLAND_STYLE,
            STADTGRENZE_WAND_STYLE,
          ],
          coversBase: true,
        },
        {
          // flight dates from Geobasis MeshAktuell.geojson: Wuppertal blocks
          // LE1447T12 (20.06.2025), LE1447T34 (02.07.2025) and, at the east
          // edge, HA1446T23 (08.03.2025); statewide 2022–2025, mostly 2024/25
          title: "NRW 24/25",
          styles: [NRW_MESH_3D_STYLE],
          coversBase: true,
          description3d: {
            inhalt: `3D-Mesh NRW von Geobasis NRW, berechnet aus Luftbildern der landesweiten Bildflüge und direkt aus dem I3S-Dienst des Landes geladen. Wuppertal wurde größtenteils am 20.06.2025 beflogen, der Süden um Cronenberg und Müngsten am 02.07.2025 und der Osten um Beyenburg am 08.03.2025. Im übrigen Land stammen die Bildflüge überwiegend aus den Jahren 2024 und 2025. © Geobasis NRW, Datenlizenz Deutschland – Zero – Version 2.0.`,
            eignung: `${MESH_EIGNUNG_ALLGEMEIN} Das 3D-Mesh NRW deckt das ganze Land ab und zeigt damit auch das Umland von Wuppertal. Die Wuppertaler Bildflüge fanden größtenteils im Sommer statt, die Bäume tragen also Laub: Grünflächen sind gut zu erkennen, Straßen und Wege unter Baumkronen dagegen teilweise verdeckt. Im Osten um Beyenburg wurde im März beflogen, dort sind die Bäume noch kahl.`,
          },
        },
      ],
      entries: ["luftbild", "luftbild25"],
    },
  ],
};
