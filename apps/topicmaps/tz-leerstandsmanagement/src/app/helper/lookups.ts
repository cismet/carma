import { gql } from "./graphql";
import type { FlaecheEntry, LookupEntry, Lookups } from "../types/lookups";

/** keys of ls_foto_art (seeded from wupp #4137) */
export const FOTO_ART_KEY = {
  AUSSEN: 1,
  ZUWEG_LINKS: 2,
  ZUWEG_RECHTS: 3,
  INNEN: 4,
} as const;

/** keys of ls_vorhanden */
export const VORHANDEN_KEY = { JA: 1, NEIN: 2, UNBEKANNT: 3 } as const;

/** keys of ls_gastronomie */
export const GASTRONOMIE_KEY = { JA: 1, NEIN: 2, UNKLAR: 3 } as const;

export const NACHNUTZUNG_ANLASS_KEY = {
  VERMIETET: 1,
  ZWISCHENNUTZUNG: 2,
} as const;

export const FOERDERUNG_KEY = {
  UNBEKANNT: 1,
  KEINE: 2,
  GEFOERDERT: 3,
} as const;

/** `quelle` is a plain text column; these are the allowed values from #4137 */
export const QUELLE_OPTIONS = [
  "Erfassung vor Ort",
  "Eigentümer*in/Verwalter*in",
  "Makler*innen-Information",
  "Internet",
  "Sonstige Quelle",
];

const LOOKUP_QUERY = `{
  ls_foto_art(order_by: {key: asc}) { id key name }
  ls_vorhanden(order_by: {key: asc}) { id key name }
  ls_nutzungsart(order_by: {key: asc}) { id key name }
  ls_gastronomie(order_by: {key: asc}) { id key name }
  ls_flaeche(order_by: {key: asc}) { id key name min max }
  ls_nachnutzung_anlass(order_by: {key: asc}) { id key name }
  ls_nachnutzungsart(order_by: {key: asc}) { id key name }
  ls_zwischennutzungsart(order_by: {key: asc}) { id key name }
  ls_foerderung(order_by: {key: asc}) { id key name }
}`;

export const spacedSlashes = (name: string) =>
  name.replace(/(?<=\p{L})\/(?=\p{L})/gu, " / ");

const spaced = <T extends LookupEntry>(entries: T[]) =>
  entries.map((e) => ({ ...e, name: spacedSlashes(e.name) }));

interface LookupResponse {
  ls_foto_art: LookupEntry[];
  ls_vorhanden: LookupEntry[];
  ls_nutzungsart: LookupEntry[];
  ls_gastronomie: LookupEntry[];
  ls_flaeche: FlaecheEntry[];
  ls_nachnutzung_anlass: LookupEntry[];
  ls_nachnutzungsart: LookupEntry[];
  ls_zwischennutzungsart: LookupEntry[];
  ls_foerderung: LookupEntry[];
}

export async function loadLookups(jwt: string): Promise<Lookups> {
  const data = await gql<LookupResponse>(jwt, LOOKUP_QUERY);
  return {
    fotoArt: spaced(data.ls_foto_art),
    vorhanden: spaced(data.ls_vorhanden),
    nutzungsart: spaced(data.ls_nutzungsart),
    gastronomie: spaced(data.ls_gastronomie),
    flaeche: spaced(data.ls_flaeche),
    nachnutzungAnlass: spaced(data.ls_nachnutzung_anlass),
    nachnutzungsart: spaced(data.ls_nachnutzungsart),
    zwischennutzungsart: spaced(data.ls_zwischennutzungsart),
    foerderung: spaced(data.ls_foerderung),
  };
}

export const byKey = (entries: LookupEntry[], key: number) =>
  entries.find((e) => e.key === key);

export const idOfKey = (entries: LookupEntry[], key: number): number => {
  const entry = byKey(entries, key);
  if (!entry) throw new Error(`Lookup key ${key} fehlt in der Datenbank`);
  return entry.id;
};
