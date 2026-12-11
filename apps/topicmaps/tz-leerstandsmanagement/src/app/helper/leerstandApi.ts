import { gql } from "./graphql";
import { inStep } from "./request";
import { utmPoint, utmToLngLat, type Utm } from "./geo";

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

interface LookupRef {
  id: number;
  name: string;
}

interface LsInfoRow {
  id: number;
  adresse: string | null;
  zus_adressangabe: string | null;
  flaechengroesse: number | null;
  kaltmiete: number | null;
  geschosse: number | null;
  vorherige_nutzung: string | null;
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
  fotos: number | null;
  geo_field: { type: string; coordinates: [number, number] } | null;
  ls_nutzungsart: LookupRef | null;
  ls_gastronomie: LookupRef | null;
  flaecheObject: FlaechenKlasse | null;
  rolltreppeObject: LookupRef | null;
  personenaufzugObject: LookupRef | null;
  lastenaufzugObject: LookupRef | null;
  fotosArray: {
    id: number;
    ls_foto: {
      id: number;
      link: string | null;
      beschreibung: string | null;
      ls_foto_art: { key: number; name: string } | null;
    } | null;
  }[];
}

const LS_INFO_FIELDS = `
    id
    adresse
    zus_adressangabe
    flaechengroesse
    kaltmiete
    geschosse
    vorherige_nutzung
    gastronomie_begruendung
    ausstattung
    sonstige_hinweise
    quelle
    link
    verfuegbar
    leerstand_seit
    erfasser
    erfassungsdatum
    letzte_aenderung_nutzer
    letzte_aenderung_zeit
    fotos
    geo_field
    ls_nutzungsart { id name }
    ls_gastronomie { id name }
    flaecheObject { id name min max }
    rolltreppeObject { id name }
    personenaufzugObject { id name }
    lastenaufzugObject { id name }
    fotosArray {
      id
      ls_foto {
        id
        link
        beschreibung
        ls_foto_art { key name }
      }
    }`;

const LIST_QUERY = `{
  ls_info(order_by: {id: asc}) {${LS_INFO_FIELDS}
  }
}`;

const BY_ID_QUERY = `query($id: Int!) {
  ls_info(where: { id: { _eq: $id } }) {${LS_INFO_FIELDS}
  }
}`;

const toFeature = (row: LsInfoRow): LeerstandFeature | undefined => {
  if (!row.geo_field || row.geo_field.type !== "Point") return undefined;
  const [lng, lat] = utmToLngLat(row.geo_field.coordinates);
  return {
    type: "Feature",
    id: row.id,
    geometry: { type: "Point", coordinates: [lng, lat] },
    properties: {
      id: row.id,
      adresse: row.adresse,
      zus_adressangabe: row.zus_adressangabe,
      flaeche: row.flaecheObject,
      flaechengroesse: row.flaechengroesse,
      kaltmiete: row.kaltmiete,
      geschosse: row.geschosse,
      rolltreppe: row.rolltreppeObject?.name ?? null,
      personenaufzug: row.personenaufzugObject?.name ?? null,
      lastenaufzug: row.lastenaufzugObject?.name ?? null,
      nutzungsart: row.ls_nutzungsart?.name ?? null,
      vorherige_nutzung: row.vorherige_nutzung,
      gastronomie: row.ls_gastronomie?.name ?? null,
      gastronomie_begruendung: row.gastronomie_begruendung,
      ausstattung: row.ausstattung,
      sonstige_hinweise: row.sonstige_hinweise,
      quelle: row.quelle,
      link: row.link,
      verfuegbar: row.verfuegbar,
      leerstand_seit: row.leerstand_seit,
      erfasser: row.erfasser,
      erfassungsdatum: row.erfassungsdatum,
      letzte_aenderung_nutzer: row.letzte_aenderung_nutzer,
      letzte_aenderung_zeit: row.letzte_aenderung_zeit,
      rolltreppe_id: row.rolltreppeObject?.id ?? null,
      personenaufzug_id: row.personenaufzugObject?.id ?? null,
      lastenaufzug_id: row.lastenaufzugObject?.id ?? null,
      nutzungsart_id: row.ls_nutzungsart?.id ?? null,
      gastronomie_id: row.ls_gastronomie?.id ?? null,
      fotos_key: row.fotos,
      fotos: row.fotosArray.flatMap((f) =>
        f.ls_foto?.link
          ? [
              {
                link: f.ls_foto.link,
                beschreibung: f.ls_foto.beschreibung,
                artKey: f.ls_foto.ls_foto_art?.key ?? null,
                artName: f.ls_foto.ls_foto_art?.name ?? null,
                fotoId: f.ls_foto.id,
                joinId: f.id,
              },
            ]
          : []
      ),
    },
  };
};

export async function loadLeerstaende(
  jwt: string
): Promise<LeerstandFeatureCollection> {
  const data = await gql<{ ls_info: LsInfoRow[] }>(jwt, LIST_QUERY);
  const features = data.ls_info.flatMap((row) => toFeature(row) ?? []);
  return { type: "FeatureCollection", features };
}

export async function loadLeerstand(
  jwt: string,
  id: number
): Promise<LeerstandFeature | undefined> {
  const data = await gql<{ ls_info: LsInfoRow[] }>(jwt, BY_ID_QUERY, { id });
  const row = data.ls_info[0];
  return row ? toFeature(row) : undefined;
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
  photos: NewLeerstandPhoto[];
}

export interface NewLeerstand extends LeerstandInput {
  utm: Utm;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** local wall-clock time without zone, as Hasura's `timestamp` expects it */
const localTimestamp = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T` +
  `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.` +
  `${pad(d.getMilliseconds(), 3)}`;

const localDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const columnsOf = (input: LeerstandInput) => ({
  adresse: input.adresse || null,
  zus_adressangabe: input.zus_adressangabe || null,
  flaeche: input.flaeche,
  flaechengroesse: input.flaechengroesse ?? null,
  kaltmiete: input.kaltmiete ?? null,
  geschosse: input.geschosse,
  rolltreppe: input.rolltreppe ?? null,
  personenaufzug: input.personenaufzug ?? null,
  lastenaufzug: input.lastenaufzug ?? null,
  vorherige_nutzungsart: input.vorherige_nutzungsart,
  vorherige_nutzung: input.vorherige_nutzung || null,
  gastronomie: input.gastronomie,
  gastronomie_begruendung: input.gastronomie_begruendung || null,
  ausstattung: input.ausstattung || null,
  sonstige_hinweise: input.sonstige_hinweise || null,
  quelle: input.quelle,
  link: input.link || null,
  verfuegbar: input.verfuegbar,
  leerstand_seit: input.leerstand_seit,
});

const fotoInsertOf = (p: NewLeerstandPhoto) => ({
  ls_foto: {
    data: {
      link: p.link,
      art: p.artId,
      beschreibung: p.beschreibung || null,
    },
  },
});

const INSERT_MUTATION = `mutation($objects: [ls_info_insert_input!]!) {
  insert_ls_info(objects: $objects) { affected_rows }
}`;

const FIND_BY_STAMP_QUERY = `query($user: String!, $stamp: timestamp!) {
  ls_info(where: { erfasser: { _eq: $user }, letzte_aenderung_zeit: { _eq: $stamp } }, order_by: {id: desc}, limit: 1) {
    id
  }
}`;

const FIX_ARRAY_KEY_MUTATION = `mutation($id: Int!, $tmpKey: Int!) {
  update_ls_info(where: { id: { _eq: $id } }, _set: { fotos: $id }) { affected_rows }
  update_ls_info_ls_foto(where: { ls_info_reference: { _eq: $tmpKey } }, _set: { ls_info_reference: $id }) { affected_rows }
}`;

/**
 * Stores a new Leerstand together with its photos.
 *
 * The proxy does not return the generated id (`returning` is rejected), so
 * the row is inserted with a millisecond timestamp, read back by
 * erfasser + timestamp, and the cids array key (`fotos` on ls_info,
 * `ls_info_reference` on ls_info_ls_foto) is then rewritten from a temporary
 * key to the real id, matching the cids convention array key == master id.
 */
export async function saveLeerstand(
  jwt: string,
  user: string,
  input: NewLeerstand
): Promise<number> {
  const now = new Date();
  const stamp = localTimestamp(now);
  const tmpKey = Date.now() % 2147483647;

  const object: Record<string, unknown> = {
    ...columnsOf(input),
    erfasser: user,
    erfassungsdatum: localDate(now),
    letzte_aenderung_nutzer: user,
    letzte_aenderung_zeit: stamp,
    geo_field: utmPoint(input.utm),
    fotos: tmpKey,
    fotosArray: { data: input.photos.map(fotoInsertOf) },
  };

  await inStep("beim Speichern des Leerstands", () =>
    gql(jwt, INSERT_MUTATION, { objects: [object] })
  );

  const id = await inStep("beim Abrufen der neuen ID", async () => {
    const found = await gql<{ ls_info: { id: number }[] }>(
      jwt,
      FIND_BY_STAMP_QUERY,
      { user, stamp }
    );
    const newId = found.ls_info[0]?.id;
    if (!newId) {
      throw new Error("Datensatz gespeichert, aber die neue ID wurde nicht gefunden");
    }
    return newId;
  });

  await inStep("beim Zuordnen der Fotos", () =>
    gql(jwt, FIX_ARRAY_KEY_MUTATION, { id, tmpKey })
  );
  return id;
}

export async function updateLeerstand(
  jwt: string,
  user: string,
  existing: Pick<LeerstandProperties, "id" | "fotos_key">,
  input: LeerstandInput,
  removedPhotos: LeerstandPhoto[]
): Promise<void> {
  const id = existing.id;
  const fotosKey = existing.fotos_key ?? id;
  const variables: Record<string, unknown> = {
    id,
    set: {
      ...columnsOf(input),
      fotos: fotosKey,
      letzte_aenderung_nutzer: user,
      letzte_aenderung_zeit: localTimestamp(new Date()),
    },
  };
  const params = ["$id: Int!", "$set: ls_info_set_input!"];
  const fields = [
    "update_ls_info(where: { id: { _eq: $id } }, _set: $set) { affected_rows }",
  ];
  if (removedPhotos.length > 0) {
    variables.joinIds = removedPhotos.map((p) => p.joinId);
    variables.fotoIds = removedPhotos.map((p) => p.fotoId);
    params.push("$joinIds: [Int!]!", "$fotoIds: [Int!]!");
    fields.push(
      "delete_ls_info_ls_foto(where: { id: { _in: $joinIds } }) { affected_rows }",
      "delete_ls_foto(where: { id: { _in: $fotoIds } }) { affected_rows }"
    );
  }
  if (input.photos.length > 0) {
    variables.newPhotos = input.photos.map((p) => ({
      ls_info_reference: fotosKey,
      ...fotoInsertOf(p),
    }));
    params.push("$newPhotos: [ls_info_ls_foto_insert_input!]!");
    fields.push(
      "insert_ls_info_ls_foto(objects: $newPhotos) { affected_rows }"
    );
  }
  const mutation = `mutation(${params.join(", ")}) {\n  ${fields.join(
    "\n  "
  )}\n}`;

  const result = await inStep("beim Speichern der Änderungen", () =>
    gql<{ update_ls_info: { affected_rows: number } }>(jwt, mutation, variables)
  );
  if (result.update_ls_info.affected_rows === 0) {
    throw new Error("Der Leerstand existiert nicht mehr");
  }
}
