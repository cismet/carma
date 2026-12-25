import type { LayerMap, NamedLayers } from "@carma-appframeworks/portals";

/*
 * Base maps that cover all of Germany, so an instance has a complete map
 * switch before it names a single map of its own. All of them are free to use
 * with the attribution given here.
 */

const BKG_STYLES = "https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/styles";

export const germanNamedLayers: NamedLayers = {
  basemapde_farbe: { type: "vector", style: `${BKG_STYLES}/bm_web_col.json` },
  basemapde_grau: { type: "vector", style: `${BKG_STYLES}/bm_web_gry.json` },
};

const basemapInhalt = (style: string) =>
  `<span>Vektorkarte </span><a href="https://basemap.de/web-vektor/" target="_blank" rel="noopener noreferrer">basemap.de Web Vektor</a><span> des Bundesamtes für Kartographie und Geodäsie (BKG), Kartenstil „${style}“. Sie wird aus den amtlichen Geodaten der Länder und des Bundes erstellt. © GeoBasis-DE / BKG, </span><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>`;

export const germanBaseMaps = {
  basemapFarbe: {
    title: "Stadtplan (basemap.de)",
    layers: "basemapde_farbe@100",
    description: "basemap.de Web Vektor Farbe © GeoBasis-DE / BKG, CC BY 4.0",
    inhalt: basemapInhalt("Farbe"),
    eignung:
      "Der Karteninhalt nimmt mit dem Maßstab ab, die Karte ist deshalb in jeder Zoomstufe lesbar. Sie lädt schnell und passt zu den meisten Themen.",
  },
  basemapGrau: {
    title: "Graue Karte (basemap.de)",
    layers: "basemapde_grau@100",
    description: "basemap.de Web Vektor Grau © GeoBasis-DE / BKG, CC BY 4.0",
    inhalt: basemapInhalt("Grau"),
    eignung:
      "Die Karte ist in Grautönen gehalten. Farbige Themenkarten sind darauf gut zu erkennen.",
  },
  basemapRelief: {
    title: "Reliefkarte (basemap.de)",
    layers: "basemap_relief@70",
    description: "basemap.de Web Vektor Relief © GeoBasis-DE / BKG, CC BY 4.0",
    inhalt: basemapInhalt("Relief"),
    eignung:
      "Schummerung und Höhenlinien zeigen die Form des Geländes. Das hilft zum Beispiel bei Radwegen oder beim Abfluss von Regenwasser.",
  },
  osm: {
    title: "OpenStreetMap",
    layers: "osm_shortbread@100",
    description: "OpenStreetMap (Shortbread) © OpenStreetMap contributors",
    inhalt: `<span>Vektorkarte aus den Daten von OpenStreetMap, gehostet von der </span><a href="https://cismet.de/" target="_blank" rel="noopener noreferrer">cismet GmbH</a><span>. Kachelschema </span><a href="https://shortbread-tiles.org/" target="_blank" rel="noopener noreferrer">Shortbread</a><span>, Kartenstil nach OSM Bright. © </span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a><span>, ODbL 1.0</span>`,
    eignung:
      "Freiwillige pflegen die Karte. Sie zeigt viele Wege, Geschäfte und Einrichtungen, die in amtlichen Karten fehlen. Wie vollständig und aktuell sie ist, hängt vom Ort ab.",
  },
} satisfies LayerMap;
