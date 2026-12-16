export interface LookupEntry {
  id: number;
  key: number;
  name: string;
}

export interface FlaecheEntry extends LookupEntry {
  min: number | null;
  max: number | null;
}

export interface Lookups {
  fotoArt: LookupEntry[];
  vorhanden: LookupEntry[];
  nutzungsart: LookupEntry[];
  gastronomie: LookupEntry[];
  flaeche: FlaecheEntry[];
  nachnutzungAnlass: LookupEntry[];
  nachnutzungsart: LookupEntry[];
  zwischennutzungsart: LookupEntry[];
  foerderung: LookupEntry[];
}
