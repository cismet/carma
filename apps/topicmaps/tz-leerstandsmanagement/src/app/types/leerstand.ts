import type { BuildingInfo, LngLat, Utm } from "./location";

export interface LeerstandPhoto {
  link: string;
  beschreibung: string | null;
  artKey: number | null;
  artName: string | null;
  fotoId: number;
  joinId: number;
}

export interface FlaechenKlasse {
  id: number;
  name: string;
  min: number | null;
  max: number | null;
}

export interface LeerstandProperties {
  id: number;
  adresse: string | null;
  zus_adressangabe: string | null;
  flaeche: FlaechenKlasse | null;
  flaechengroesse: number | null;
  kaltmiete: number | null;
  geschosse: number | null;
  rolltreppe: string | null;
  personenaufzug: string | null;
  lastenaufzug: string | null;
  nutzungsart: string | null;
  vorherige_nutzung: string | null;
  gastronomie: string | null;
  gastronomie_begruendung: string | null;
  ausstattung: string | null;
  sonstige_hinweise: string | null;
  quelle: string | null;
  link: string | null;
  verfuegbar: string | null;
  leerstand_seit: string | null;
  erfasser: string | null;
  erfassungsdatum: string | null;
  letzte_aenderung_nutzer: string | null;
  letzte_aenderung_zeit: string | null;
  rolltreppe_id: number | null;
  personenaufzug_id: number | null;
  lastenaufzug_id: number | null;
  nutzungsart_id: number | null;
  gastronomie_id: number | null;
  nachnutzung_anlass: string | null;
  nachnutzung_anlass_key: number | null;
  nachnutzer: string | null;
  nachnutzungsart: string | null;
  nachnutzungsart_id: number | null;
  zwischennutzungsart: string | null;
  zwischennutzungsart_id: number | null;
  mietvertrag_bis: string | null;
  foerderung: string | null;
  foerderung_id: number | null;
  foerderprojekt: string | null;
  nachnutzung_hinweise: string | null;
  nachnutzung_erfasser: string | null;
  nachnutzung_erfassungsdatum: string | null;
  fotos_key: number | null;
  fotos: LeerstandPhoto[];
}

export interface LeerstandFeature {
  type: "Feature";
  id: number;
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: LeerstandProperties;
}

export interface LeerstandFeatureCollection {
  type: "FeatureCollection";
  features: LeerstandFeature[];
}

export interface NewLeerstandPhoto {
  /** public URL after upload */
  link: string;
  /** id of the ls_foto_art row */
  artId: number;
  beschreibung?: string;
}

export interface LeerstandInput {
  adresse?: string;
  zus_adressangabe?: string;
  flaeche: number;
  flaechengroesse?: number;
  kaltmiete?: number;
  geschosse: number;
  /** ids of ls_vorhanden rows, only when geschosse > 1 */
  rolltreppe?: number;
  personenaufzug?: number;
  lastenaufzug?: number;
  /** id of the ls_nutzungsart row */
  vorherige_nutzungsart: number;
  vorherige_nutzung?: string;
  /** id of the ls_gastronomie row */
  gastronomie: number;
  gastronomie_begruendung?: string;
  ausstattung?: string;
  sonstige_hinweise?: string;
  quelle: string;
  link?: string;
  verfuegbar: string | null;
  leerstand_seit: string | null;
  /** lookup ids; undefined while the shop is still empty */
  nachnutzung_anlass?: number;
  nachnutzer?: string;
  nachnutzungsart?: number;
  zwischennutzungsart?: number;
  /** "9999-12-31" means "unbefristet", null "unbekannt" */
  mietvertrag_bis: string | null;
  foerderung?: number;
  foerderprojekt?: string;
  nachnutzung_hinweise?: string;
  photos: NewLeerstandPhoto[];
}

export interface NewLeerstand extends LeerstandInput {
  utm: Utm;
}

/** point placed on the map for a new Leerstand */
export interface PlacedPoint {
  lngLat: LngLat;
  utm: Utm;
  /** ALKIS building that was tapped on the map */
  building?: BuildingInfo;
}
