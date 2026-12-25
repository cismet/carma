/**
 * Services the state, the federal agencies and the Wupperverband publish for
 * every city in the area. A portal that cannot be read is built from these
 * alone, a small one gets them next to its own topics.
 */
export type ServicePick = {
  topic: string;
  url: string;
  /** layer names as the service has them, comma separated, to our title */
  layers?: Record<string, string>;
  /** a whole series of layers instead of single ones */
  series?: { name: RegExp; title: (match: RegExpExecArray) => string };
};

const GEOBASIS = "https://www.wms.nrw.de/geobasis";
const UMWELT = "https://www.wms.nrw.de/umwelt";
const WUPPERVERBAND = "https://fluggs.wupperverband.de";

const BASE = "Basiskarten und Kataster";
const TERRAIN = "Gelände und Höhen";
const PHOTOS = "Luftbilder früherer Jahre";
const HISTORY = "Historische Karten";
const PLANNING = "Planen, Bauen und Wohnen";
const TRAFFIC = "Verkehr";
const NOISE = "Lärm";
const WATER = "Gewässer";
const FLOOD = "Hochwasser und Starkregen";
const CLIMATE = "Klima";
const NATURE = "Natur und Landschaft";
const SOIL = "Boden";
const FOREST = "Wald";
const ENERGY = "Energie";
const PEOPLE = "Bevölkerung und Soziales (Zensus 2022)";
const FACILITIES = "Einrichtungen";

const floodLayers = (suffix: string) =>
  [
    "Tiefen_ueberflutungsgefaehrdete_Gebiete",
    "Tiefen_Ueberflutungsgebiet",
    "Grenze_der_ueberfluteten_Gebiete",
  ]
    .map((name) => `${name}_${suffix}`)
    .join(",");

export const nrwServices: ServicePick[] = [
  {
    topic: BASE,
    url: `${GEOBASIS}/wms_nw_abk`,
    layers: {
      nw_abk_col: "Amtliche Basiskarte (ABK), farbig",
      nw_abk_sw: "Amtliche Basiskarte (ABK), schwarz-weiß",
    },
  },
  {
    topic: BASE,
    url: `${GEOBASIS}/wms_nw_alkis`,
    layers: {
      adv_alkis_flurstuecke: "ALKIS: Flurstücke",
      adv_alkis_gebaeude: "ALKIS: Gebäude",
      adv_alkis_bauw_einricht: "ALKIS: Bauwerke und Einrichtungen",
      adv_alkis_tatsaechliche_nutzung: "ALKIS: Tatsächliche Nutzung",
      adv_alkis_gesetzl_festlegungen: "ALKIS: Gesetzliche Festlegungen",
    },
  },
  {
    topic: BASE,
    url: `${GEOBASIS}/wms_nw_dtk`,
    layers: {
      nw_dtk_col: "Digitale Topographische Karte (DTK), farbig",
      nw_dtk_sw: "Digitale Topographische Karte (DTK), schwarz-weiß",
    },
  },
  {
    topic: BASE,
    url: `${GEOBASIS}/wms_nw_dop`,
    layers: {
      nw_dop_rgb: "Luftbild (DOP), aktuell",
      nw_dop_cir: "Luftbild (DOP), Colorinfrarot",
    },
  },
  {
    topic: BASE,
    url: `${GEOBASIS}/wms_nw_dvg`,
    layers: {
      nw_dvg_gem_gesamt: "Grenzen der Städte und Gemeinden",
      nw_dvg_krs: "Grenzen der Kreise und kreisfreien Städte",
    },
  },
  {
    topic: BASE,
    url: `${GEOBASIS}/wms_nw_landbedeckung`,
    layers: { nw_landbedeckung: "Landbedeckung" },
  },
  {
    topic: BASE,
    url: `${GEOBASIS}/wms_nw_tfis`,
    layers: { nw_tfis: "Freizeitkataster (TFIS)" },
  },
  {
    topic: TERRAIN,
    url: `${GEOBASIS}/wms_nw_dgm-schummerung`,
    layers: {
      "nw_dgm-schummerung_col": "Geländeschummerung, farbig",
      "nw_dgm-schummerung_pan": "Geländeschummerung, Graustufen",
    },
  },
  {
    topic: TERRAIN,
    url: `${GEOBASIS}/wms_nw_gelaendeneigung`,
    layers: {
      nw_gelaendeneigung_10: "Geländeneigung, Skala bis 10 Grad",
      nw_gelaendeneigung_20: "Geländeneigung, Skala bis 20 Grad",
      nw_gelaendeneigung_40: "Geländeneigung, Skala bis 40 Grad",
    },
  },
  {
    topic: TERRAIN,
    url: `${GEOBASIS}/wms_nw_hl_hp`,
    layers: {
      nw_hl_hp_hoehenlinien: "Höhenlinien",
      nw_hl_hp_hoehenpunkte: "Höhenpunkte",
    },
  },
  {
    topic: PHOTOS,
    url: `${GEOBASIS}/wms_nw_hist_dop`,
    series: {
      name: /^nw_hist_dop_(\d{4})$/,
      title: ([, year]) => `Luftbild ${year}`,
    },
  },
  {
    topic: HISTORY,
    url: `${GEOBASIS}/wms_nw_tranchot`,
    layers: { nw_tranchot: "Tranchot-Karte 1801–1828" },
  },
  {
    topic: HISTORY,
    url: `${GEOBASIS}/wms_nw_uraufnahme`,
    layers: { nw_uraufnahme_rw: "Preußische Uraufnahme 1836–1850" },
  },
  {
    topic: HISTORY,
    url: `${GEOBASIS}/wms_nw_neuaufnahme`,
    layers: { nw_neuaufnahme: "Preußische Neuaufnahme 1891–1912" },
  },
  {
    topic: HISTORY,
    url: `${GEOBASIS}/wms_nw_tk25_1936-1945`,
    layers: { "nw_tk25_1936-1945": "Topographische Karte 1936–1945" },
  },
  {
    topic: HISTORY,
    url: `${GEOBASIS}/wms_nw_dgk5`,
    layers: {
      "nw_dgk5_grundriss,nw_dgk5_hoehen": "Deutsche Grundkarte 1937–2016",
    },
  },
  {
    topic: PLANNING,
    url: "https://www.wms.nrw.de/wms/wms_nw_regionalplan",
    layers: { regionalplan: "Regionalplan" },
  },
  {
    topic: PLANNING,
    url: "https://www.wms.nrw.de/boris/wms_nw_brw",
    layers: {
      "20,21": "Bodenrichtwerte: ein- und zweigeschossige Bauweise",
      "17,18": "Bodenrichtwerte: mehrgeschossige Bauweise",
      "14,15": "Bodenrichtwerte: Gewerbe, Industrie und Sondergebiete",
      "11,12": "Bodenrichtwerte: Forstwirtschaft",
      "8,9": "Bodenrichtwerte: Landwirtschaft",
    },
  },
  {
    topic: PLANNING,
    url: "https://www.wms.nrw.de/wms/wms_nw_inspire-denkmal",
    layers: {
      "ProtectedSites_Cultural_Surface,ProtectedSites_Cultural_Line,ProtectedSites_Cultural_Multipoint,ProtectedSites_Cultural_Point":
        "Denkmäler",
      "ProtectedSites_Archaeological_Surface,ProtectedSites_Archaeological_Line,ProtectedSites_Archaeological_Multipoint,ProtectedSites_Archaeological_Point":
        "Bodendenkmäler",
    },
  },
  {
    topic: TRAFFIC,
    url: "https://www.wms.nrw.de/wms/strassen_nrw_wms",
    layers: {
      "0": "Verkehrswerte",
      "5": "Zählstellen",
      "7": "Bauwerke an Straßen",
      Fahrstreifen: "Fahrstreifen",
      "4": "Straßenabschnitte und Äste",
      "3": "Ortsdurchfahrten",
    },
  },
  {
    topic: TRAFFIC,
    url: "https://www.wms.nrw.de/wms/unfallatlas",
    layers: {
      Unfallorte: "Unfallatlas: Unfallorte",
      Personenschaden_250: "Unfallatlas: Unfälle mit Personenschaden",
      Beteiligung_Fahrrad_250: "Unfallatlas: Unfälle mit Fahrrad",
      Beteiligung_Fussgaenger_250: "Unfallatlas: Unfälle mit Fußgängern",
      Beteiligung_PKW_250: "Unfallatlas: Unfälle mit Pkw",
      Beteiligung_Motorrad_250: "Unfallatlas: Unfälle mit Motorrad",
    },
  },
  {
    topic: TRAFFIC,
    url: "https://sgx.geodatenzentrum.de/wms_bnetza_eladesaeulen",
    layers: {
      "normalladeeinrichtung,schnellladeeinrichtung":
        "Ladesäulen (Bundesnetzagentur)",
    },
  },
  {
    topic: NOISE,
    url: `${UMWELT}/laerm`,
    layers: {
      STR_DEN: "Straßenlärm, ganzer Tag (LDEN)",
      STR_NGT: "Straßenlärm, nachts (LNight)",
      SCB_DEN: "Schienenlärm Eisenbahnen des Bundes, ganzer Tag (LDEN)",
      SCB_NGT: "Schienenlärm Eisenbahnen des Bundes, nachts (LNight)",
      SCS_DEN: "Schienenlärm sonstige Bahnen, ganzer Tag (LDEN)",
      SCS_NGT: "Schienenlärm sonstige Bahnen, nachts (LNight)",
      IND_DEN: "Industrielärm, ganzer Tag (LDEN)",
      IND_NGT: "Industrielärm, nachts (LNight)",
    },
  },
  {
    topic: WATER,
    url: `${WUPPERVERBAND}/WMS_WV_Oberflaechengewaesser_EZG`,
    layers: {
      "10": "Alle Gewässer",
      "8": "Talsperren",
      "9": "Gewässernamen",
      "5": "Verrohrungen",
      "2": "Einzugsgebiete der Talsperren",
      "3": "Einzugsgebiete der Gewässer ab 10 km²",
    },
  },
  {
    topic: WATER,
    url: `${WUPPERVERBAND}/WMS_WV_Bauwerke_im_Gewaesser_Messstellen`,
    layers: {
      "5": "Pegel",
      "6": "Hochwasserrückhaltebecken",
      "7": "Fischaufstiege",
      "3": "Klimastationen",
      "1": "Messstationen der Gewässergüte",
    },
  },
  {
    topic: WATER,
    url: `${WUPPERVERBAND}/WMS_WV_Gewaesserguete_Gewaesserstrukturguete`,
    layers: {
      "26": "Gewässerstrukturgüte 2013–2015",
      "18": "Gewässerstrukturgüte 1999–2012",
      "29": "Gewässergüte 2004",
    },
  },
  {
    topic: WATER,
    url: `${WUPPERVERBAND}/WMS_WV_Siedlungswasserwirtschaft`,
    layers: {
      "5": "Kläranlagen",
      "3": "Sammler",
      "1": "Einzugsgebiete der Kläranlagen",
    },
  },
  {
    topic: WATER,
    url: `${UMWELT}/wsg`,
    layers: {
      "4": "Trinkwasserschutzgebiete, festgesetzt",
      "3": "Trinkwasserschutzgebiete, geplant",
      "2": "Heilquellenschutzgebiete, festgesetzt",
    },
  },
  {
    topic: FLOOD,
    url: `${UMWELT}/wasser/uesg`,
    layers: {
      "6": "Überschwemmungsgebiete, festgesetzt",
      "5": "Überschwemmungsgebiete, vorläufig gesichert",
      "3": "Überschwemmungsgebiete, ermittelt",
      "4": "Überschwemmungsgebiete der preußischen Aufnahme",
      "1": "Rückgewinnbare Rückhalteflächen",
    },
  },
  {
    topic: FLOOD,
    url: `${UMWELT}/wasser/HW_Gefahrenkarte`,
    layers: {
      [floodLayers("hw")]: "Hochwassergefahren: häufig (HQ10–HQ50)",
      [floodLayers("mw")]: "Hochwassergefahren: mittel (HQ100)",
      [floodLayers("nw")]: "Hochwassergefahren: selten (über HQ500)",
    },
  },
  {
    topic: FLOOD,
    url: "https://sgx.geodatenzentrum.de/wms_starkregen",
    layers: {
      nw_tiefe_agw: "Starkregen: Überflutungstiefe, außergewöhnliches Ereignis",
      nw_tiefe_extrem: "Starkregen: Überflutungstiefe, extremes Ereignis",
      nw_geschw_agw:
        "Starkregen: Fließgeschwindigkeit, außergewöhnliches Ereignis",
      nw_geschw_extrem: "Starkregen: Fließgeschwindigkeit, extremes Ereignis",
    },
  },
  {
    topic: CLIMATE,
    url: `${UMWELT}/klimaanpassung_klimaanalyse`,
    layers: {
      "58": "Klimatope",
      "54": "Wärmebelastung (PET) an einem typischen Sommertag",
      "52": "Wärmebelastung (PET) an einem extremen Sommertag",
      "38": "Lufttemperatur in der Nacht, typischer Sommertag",
      "29": "Lufttemperatur in der Nacht, extremer Sommertag",
      "37": "Kaltluftvolumenstrom in der Nacht, typischer Sommertag",
      "12": "Kaltluftentstehungsgebiete",
      "18": "Handlungsprioritäten im Wirkraum",
      "17": "Bedeutung der Grün- und Freiflächen für den Ausgleich",
    },
  },
  {
    topic: NATURE,
    url: `${UMWELT}/linfos`,
    layers: {
      Naturschutzgebiete: "Naturschutzgebiete",
      Landschaftsschutzgebiet: "Landschaftsschutzgebiete",
      "FFH-Gebiete": "FFH-Gebiete",
      Vogelschutzgebiete: "Vogelschutzgebiete",
      geschuetzteBiotope: "Gesetzlich geschützte Biotope",
      Biotopkataster: "Biotopkataster",
      Biotoptypen: "Biotoptypen",
      Verbundflaechen: "Biotopverbundflächen",
      "Alleen-Kataster": "Alleenkataster",
      Naturpark: "Naturparke",
      Landschaftsraeume: "Landschaftsräume",
    },
  },
  {
    topic: SOIL,
    url: "https://www.wms.nrw.de/gd/bk050",
    layers: {
      Bodenhaupttyp: "Bodenkarte 1 : 50 000: Bodenhaupttyp",
      Schutzwuerdigkeit_naturnahe_Boeden:
        "Bodenkarte 1 : 50 000: Schutzwürdigkeit naturnaher Böden",
      Versickerungseignung: "Bodenkarte 1 : 50 000: Eignung zur Versickerung",
      "1_Meter_Waermeleitfaehigkeit_in_W_m_K":
        "Bodenkarte 1 : 50 000: Wärmeleitfähigkeit im 1. Meter",
      Grundwasser: "Bodenkarte 1 : 50 000: Grundwasser",
      Staunaesse: "Bodenkarte 1 : 50 000: Staunässe",
    },
  },
  {
    topic: SOIL,
    url: "https://www.wms.nrw.de/gd/erogef",
    layers: { "3": "Erosionsgefährdung durch Wasser" },
  },
  {
    topic: SOIL,
    url: "https://www.wms.nrw.de/wms/bodenversiegelung_luftbildbasiert",
    layers: {
      ebove: "Bodenversiegelung aus Luftbildern",
      luftbild_versiegelung_gem: "Versiegelungsgrad je Gemeinde",
    },
  },
  {
    topic: FOREST,
    url: `${UMWELT}/waldNRW`,
    layers: {
      baumartenklassifikation_nrw: "Baumarten",
      waldbedeckung: "Waldbedeckung",
      kalamitaetskarte_nadelwald: "Schadflächen im Nadelwald",
      wasserhaushaltsstufen: "Wasserhaushalt der Waldstandorte",
      naehrstoffangebot: "Nährstoffangebot der Waldstandorte",
      naturwaldzellen: "Naturwaldzellen",
    },
  },
  {
    topic: ENERGY,
    url: `${UMWELT}/erneuerbare_energien_nrw`,
    layers: {
      Windenergie: "Windenergieanlagen",
      Wasserkraft: "Wasserkraftanlagen",
      Freiflaechen_PV: "Photovoltaik auf Freiflächen",
      Biomasse: "Biomasseanlagen",
      Klaergas: "Klärgasanlagen",
    },
  },
  {
    topic: PEOPLE,
    url: "https://www.wms.nrw.de/wms/zensusatlas",
    layers: {
      bevoelkerung_100m: "Bevölkerung",
      durchschnittsalter_100m: "Durchschnittsalter",
      anteilu18_100m: "Anteil der Bevölkerung unter 18 Jahren",
      anteilue65_100m: "Anteil der Bevölkerung ab 65 Jahren",
      durchschnittHaushaltsgroesse_100m: "Durchschnittliche Haushaltsgröße",
      durchschnittMiete_100m: "Durchschnittliche Nettokaltmiete je m²",
      eigentuemerquote_100m: "Eigentümerquote",
      leerstandsquote_100m: "Anteil leer stehender Wohnungen",
      wohnflaecheBewohner_100m: "Wohnfläche je Person",
      energietraeger_100m: "Energieträger der Heizung",
      heizungsarten_100m: "Heizungsart",
    },
  },
  {
    topic: FACILITIES,
    url: "https://www.wms.nrw.de/wms/kitas",
    layers: { kitas: "Kindertagesstätten" },
  },
];
