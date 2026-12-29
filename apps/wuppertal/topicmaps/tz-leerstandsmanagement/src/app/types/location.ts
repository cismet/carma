export type LngLat = [lng: number, lat: number];
export type Utm = [x: number, y: number];

/** attributes of an ALKIS building as delivered by the vector tiles */
export interface BuildingInfo {
  /** ALKIS object id, e.g. DENW29AL1000GXa6 */
  alkisId: string;
  /** "Hauptgebäude" or "Nebengebäude" (ALKIS geb_typ, trimmed) */
  typ: string | null;
  funktion: string | null;
  geschosseOberirdisch: number | null;
  /** first address of the building, e.g. "Wall 1" */
  mainAddress: string | null;
  /** number of addresses attached to the building */
  addressCount: number;
  addresses: string[];
  /** footprint in m² */
  grundflaeche: number | null;
  geschosseUnterirdisch: number | null;
  gemarkungsnummer: number | null;
  oeffentlich: boolean;
  baudenkmal: {
    nummer: string | null;
    eintragung: string | null;
    /** id on the Denkmalliste online */
    vid: string | null;
  } | null;
}

export interface NearbyAddress {
  street: string;
  number: string;
  /** distance from the placed point in metres */
  distance: number;
}

export interface LocationInfo {
  /** nearest official address point, used when no ALKIS building is hit */
  address?: NearbyAddress;
  stadtbezirk?: string;
}

/** nearest address of a free point: still loading, none in the search window, lookup failed, or found */
export type NearestAddress = NearbyAddress | "loading" | "none" | "failed";
