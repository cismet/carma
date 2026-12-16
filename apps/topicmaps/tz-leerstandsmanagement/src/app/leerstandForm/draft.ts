import dayjs, { type Dayjs } from "dayjs";
import {
  flaecheIdOfQm,
  formatEuro,
  kaltmieteProQm,
  kaltmieteProQmRange,
  parseLink,
} from "../helper/leerstandHelper";
import {
  FOERDERUNG_KEY,
  FOTO_ART_KEY,
  GASTRONOMIE_KEY,
  NACHNUTZUNG_ANLASS_KEY,
  byKey,
  idOfKey,
} from "../helper/lookups";
import type {
  DatumModus,
  Draft,
  MietvertragModus,
  NachnutzungAnlass,
  Option,
  PhotoField,
  PhotoGroup,
  WizardStep,
} from "../types/form";
import type {
  LeerstandInput,
  LeerstandPhoto,
  LeerstandProperties,
  NewLeerstandPhoto,
} from "../types/leerstand";
import type { LookupEntry, Lookups } from "../types/lookups";

export const PHOTO_GROUPS: PhotoGroup<PhotoField>[] = [
  {
    name: "fotosAussen",
    short: "Außen",
    label: "Außenansicht",
    artKey: FOTO_ART_KEY.AUSSEN,
    min: 1,
    max: 3,
  },
  {
    name: "fotosLinks",
    short: "Links",
    label: "Zuweg/Umgebung links",
    artKey: FOTO_ART_KEY.ZUWEG_LINKS,
    min: 1,
    max: 3,
  },
  {
    name: "fotosRechts",
    short: "Rechts",
    label: "Zuweg/Umgebung rechts",
    artKey: FOTO_ART_KEY.ZUWEG_RECHTS,
    min: 1,
    max: 3,
  },
  {
    name: "fotosInnen",
    short: "Innen",
    label: "Innen",
    artKey: FOTO_ART_KEY.INNEN,
    min: 0,
    max: 5,
  },
];

export const STEPS: WizardStep[] = [
  {
    key: "fotos",
    title: "Fotos vom Rundgang",
    hint: "Außen, links und rechts brauchen je mindestens ein Foto, innen ist freiwillig.",
  },
  {
    key: "objekt",
    title: "Objekt und Fläche",
    hint: "Angaben zur Ladenfläche. Der Vorschlag aus ALKIS ist überschreibbar.",
  },
  {
    key: "verfuegbar",
    title: "Verfügbarkeit und Quelle",
    hint: "Seit wann steht die Fläche leer, wann ist sie frei und woher stammt die Information?",
  },
  {
    key: "nachnutzung",
    title: "Nachnutzung",
    hint: "Ist die Fläche vermietet oder zwischengenutzt, wird hier die Nachnutzung erfasst.",
    editOnly: true,
  },
  {
    key: "pruefen",
    title: "Prüfen und speichern",
    hint: "Letzter Blick vor dem Speichern.",
  },
];

export const SHOW_EXACT_FLAECHE = false;

/** only asked when the shop spans more than one storey */
export const AUFZUG_FIELDS = [
  ["rolltreppe", "Rolltreppe"],
  ["personenaufzug", "Personenaufzug"],
  ["lastenaufzug", "Lastenaufzug"],
] as const;

export const asOptions = <T extends string>(
  values: readonly T[]
): Option<T>[] => values.map((v) => ({ value: v, label: v }));

export const DATUM_OPTIONS: Option<DatumModus>[] = [
  { value: "sofort", label: "sofort (heute)" },
  { value: "monat", label: "Monat/Jahr" },
  { value: "unbekannt", label: "unbekannt" },
];

export const ANLASS_OPTIONS: Option<NachnutzungAnlass>[] = [
  { value: "leer", label: "Noch leer" },
  { value: "vermietet", label: "Vermietet" },
  { value: "zwischennutzung", label: "Zwischennutzung" },
];

const ANLASS_KEY: Record<NachnutzungAnlass, number | undefined> = {
  leer: undefined,
  vermietet: NACHNUTZUNG_ANLASS_KEY.VERMIETET,
  zwischennutzung: NACHNUTZUNG_ANLASS_KEY.ZWISCHENNUTZUNG,
};

const anlassOfKey = (key: number | null): NachnutzungAnlass =>
  key === NACHNUTZUNG_ANLASS_KEY.VERMIETET
    ? "vermietet"
    : key === NACHNUTZUNG_ANLASS_KEY.ZWISCHENNUTZUNG
    ? "zwischennutzung"
    : "leer";

/** agreed with the backend: a lease without end date is stored as this date */
const MIETVERTRAG_UNBEFRISTET = "9999-12-31";

export const MIETVERTRAG_OPTIONS: Option<MietvertragModus>[] = [
  { value: "monat", label: "Monat/Jahr" },
  { value: "unbefristet", label: "unbefristet" },
  { value: "unbekannt", label: "unbekannt" },
];

export const labelOf = <T>(options: Option<T>[], value?: T) =>
  options.find((o) => o.value === value)?.label;

export const lookupOptions = (entries: LookupEntry[]) =>
  entries.map((e) => ({ value: e.id, label: e.name }));

export const nameOf = (entries: LookupEntry[], id?: number) =>
  entries.find((e) => e.id === id)?.name;

export const trimmed = (text: string) =>
  text.trim() === "" ? undefined : text.trim();

export const parseFlaeche = (text: string) => {
  const value = parseFloat(text.replace(",", "."));
  return isNaN(value) || value <= 0 ? undefined : value;
};

const parseEuro = (text: string) => {
  let s = text.replace(/[\s€]/g, "");
  if (s === "") return undefined;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const value = Number(s);
  return isNaN(value) || value < 0 ? undefined : value;
};

const germanNumber = (n: number | null) =>
  n != null ? String(n).replace(".", ",") : "";

export const linkText = (href: string) => {
  const url = new URL(href);
  const rest = url.pathname + url.search + url.hash;
  return url.hostname.replace(/^www\./, "") + (rest === "/" ? "" : rest);
};

const datumFromStored = (stored: string | null) => {
  const date = stored ? dayjs(stored) : undefined;
  return date?.isValid()
    ? { modus: "monat" as const, monat: date }
    : { modus: "unbekannt" as const, monat: undefined };
};

const storedDatumOf = (
  modus: DatumModus,
  monat: Dayjs | undefined,
  stored: string | null | undefined
): string | null => {
  if (modus === "sofort") return dayjs().format("YYYY-MM-DD");
  if (modus !== "monat" || !monat) return null;
  if (stored && monat.isSame(dayjs(stored), "month")) return stored;
  return monat.startOf("month").format("YYYY-MM-DD");
};

const monthText = (monat: Dayjs | undefined) =>
  monat?.format("MM/YYYY") ?? "Monat fehlt";

export const datumText = (modus: DatumModus, monat: Dayjs | undefined) =>
  modus === "monat" ? monthText(monat) : labelOf(DATUM_OPTIONS, modus);

export const mietvertragText = (
  modus: MietvertragModus | undefined,
  monat: Dayjs | undefined
) => (modus === "monat" ? monthText(monat) : modus ?? "fehlt");

export const emptyDraft = (geschosse?: number): Draft => ({
  photos: {
    fotosAussen: [],
    fotosLinks: [],
    fotosRechts: [],
    fotosInnen: [],
  },
  adresse: undefined,
  zus_adressangabe: "",
  flaeche: "",
  kaltmiete: "",
  geschosse,
  vorherige_nutzung: "",
  gastronomie_begruendung: "",
  ausstattung: "",
  sonstige_hinweise: "",
  link: "",
  leerstandSeitModus: "sofort",
  verfuegbarModus: "sofort",
  nachnutzungAnlass: "leer",
  nachnutzungName: "",
  foerderprojekt: "",
  nachnutzungHinweise: "",
});

export const storedPhotoId = (photo: LeerstandPhoto) =>
  `ls_foto_${photo.fotoId}`;

export const draftFromExisting = (
  existing: LeerstandProperties,
  lookups: Lookups
): Draft => {
  const draft = emptyDraft(existing.geschosse ?? undefined);
  for (const group of PHOTO_GROUPS) {
    draft.photos[group.name] = existing.fotos
      .filter((f) => f.artKey === group.artKey)
      .map((f) => ({ id: storedPhotoId(f), url: f.link }));
  }
  const leerstandSeit = datumFromStored(existing.leerstand_seit);
  const verfuegbar = datumFromStored(existing.verfuegbar);
  const anlass = anlassOfKey(existing.nachnutzung_anlass_key);
  const mietvertragBis = existing.mietvertrag_bis
    ? dayjs(existing.mietvertrag_bis)
    : undefined;
  const unbefristet = mietvertragBis?.year() === 9999;
  const umgewidmet = anlass !== "leer";
  return {
    ...draft,
    adresse: existing.adresse ?? undefined,
    zus_adressangabe: existing.zus_adressangabe ?? "",
    flaecheId:
      existing.flaeche?.id ??
      flaecheIdOfQm(lookups.flaeche, existing.flaechengroesse),
    flaeche: germanNumber(existing.flaechengroesse),
    kaltmiete: germanNumber(existing.kaltmiete),
    rolltreppe: existing.rolltreppe_id ?? undefined,
    personenaufzug: existing.personenaufzug_id ?? undefined,
    lastenaufzug: existing.lastenaufzug_id ?? undefined,
    vorherige_nutzungsart: existing.nutzungsart_id ?? undefined,
    vorherige_nutzung: existing.vorherige_nutzung ?? "",
    gastronomie: existing.gastronomie_id ?? undefined,
    gastronomie_begruendung: existing.gastronomie_begruendung ?? "",
    ausstattung: existing.ausstattung ?? "",
    sonstige_hinweise: existing.sonstige_hinweise ?? "",
    quelle: existing.quelle ?? undefined,
    link: existing.link ?? "",
    leerstandSeitModus: leerstandSeit.modus,
    leerstandSeitMonat: leerstandSeit.monat,
    verfuegbarModus: verfuegbar.modus,
    verfuegbarMonat: verfuegbar.monat,
    nachnutzungAnlass: anlass,
    nachnutzungName: existing.nachnutzer ?? "",
    nachnutzungsart: existing.nachnutzungsart_id ?? undefined,
    zwischennutzungsart: existing.zwischennutzungsart_id ?? undefined,
    mietvertragModus: unbefristet
      ? "unbefristet"
      : mietvertragBis?.isValid()
      ? "monat"
      : umgewidmet
      ? "unbekannt"
      : undefined,
    mietvertragMonat:
      !unbefristet && mietvertragBis?.isValid() ? mietvertragBis : undefined,
    foerderung: existing.foerderung_id ?? undefined,
    foerderprojekt: existing.foerderprojekt ?? "",
    nachnutzungHinweise: existing.nachnutzung_hinweise ?? "",
  };
};

// photos compare by id and months by month, so a re-picked equal value is not a change
const draftKey = (d: Draft) => {
  const plain = {
    ...d,
    photos: PHOTO_GROUPS.map((g) => d.photos[g.name].map((p) => p.id)),
    leerstandSeitMonat: d.leerstandSeitMonat?.format("YYYY-MM"),
    verfuegbarMonat: d.verfuegbarMonat?.format("YYYY-MM"),
    mietvertragMonat: d.mietvertragMonat?.format("YYYY-MM"),
  };
  return JSON.stringify(plain, Object.keys(plain).sort());
};

export const sameDraft = (a: Draft, b: Draft) => draftKey(a) === draftKey(b);

const nachnutzungKey = (d: Draft) =>
  JSON.stringify([
    d.nachnutzungAnlass,
    d.nachnutzungName.trim(),
    d.nachnutzungsart,
    d.zwischennutzungsart,
    d.mietvertragModus,
    d.mietvertragMonat?.format("YYYY-MM"),
    d.foerderung,
    d.foerderprojekt.trim(),
    d.nachnutzungHinweise.trim(),
  ]);

export const nachnutzungChanged = (a: Draft, b: Draft) =>
  nachnutzungKey(a) !== nachnutzungKey(b);

export const deriveDraft = (
  draft: Draft,
  lookups: Lookups,
  linkCheck?: { url: string; ok: boolean }
) => {
  const flaeche = parseFlaeche(draft.flaeche);
  const kaltmiete = parseEuro(draft.kaltmiete);
  const flaecheKlasse = lookups.flaeche.find((k) => k.id === draft.flaecheId);
  const proQm =
    flaeche !== undefined ? kaltmieteProQm(kaltmiete, flaeche) : undefined;
  const link = parseLink(draft.link);
  const linkUnreachable = !!link && linkCheck?.url === link && !linkCheck.ok;
  const gastronomieJaId = byKey(lookups.gastronomie, GASTRONOMIE_KEY.JA)?.id;
  const gefoerdertId = byKey(lookups.foerderung, FOERDERUNG_KEY.GEFOERDERT)?.id;
  return {
    flaeche,
    flaecheKlasse,
    kaltmiete,
    kaltmieteInvalid: draft.kaltmiete.trim() !== "" && kaltmiete === undefined,
    proQmText:
      proQm !== undefined
        ? formatEuro(proQm)
        : kaltmieteProQmRange(kaltmiete, flaecheKlasse),
    link,
    linkInvalid: link === undefined,
    linkUnreachable,
    linkBad: link === undefined || linkUnreachable,
    gastronomieJa:
      draft.gastronomie !== undefined && draft.gastronomie === gastronomieJaId,
    multiStorey: (draft.geschosse ?? 0) > 1,
    // the status chips exist only in the edit wizard, so a new draft stays "leer"
    umgewidmet: draft.nachnutzungAnlass !== "leer",
    vermietet: draft.nachnutzungAnlass === "vermietet",
    gefoerdert:
      draft.foerderung !== undefined && draft.foerderung === gefoerdertId,
  };
};

export type Derived = ReturnType<typeof deriveDraft>;

const nachnutzungInput = (
  draft: Draft,
  d: Derived,
  lookups: Lookups,
  existing?: LeerstandProperties
) => {
  const anlassKey = ANLASS_KEY[draft.nachnutzungAnlass];
  if (anlassKey === undefined) return { mietvertrag_bis: null };
  return {
    nachnutzung_anlass: idOfKey(lookups.nachnutzungAnlass, anlassKey),
    nachnutzer: trimmed(draft.nachnutzungName),
    nachnutzungsart: d.vermietet ? draft.nachnutzungsart : undefined,
    zwischennutzungsart: d.vermietet ? undefined : draft.zwischennutzungsart,
    mietvertrag_bis:
      draft.mietvertragModus === "monat"
        ? storedDatumOf(
            "monat",
            draft.mietvertragMonat,
            existing?.mietvertrag_bis
          )
        : draft.mietvertragModus === "unbefristet"
        ? MIETVERTRAG_UNBEFRISTET
        : null,
    foerderung: draft.foerderung,
    foerderprojekt: d.gefoerdert ? trimmed(draft.foerderprojekt) : undefined,
    nachnutzung_hinweise: trimmed(draft.nachnutzungHinweise),
  };
};

/** only valid once nothing is missing */
export const draftToInput = (
  draft: Draft,
  d: Derived,
  lookups: Lookups,
  adresse: string,
  photos: NewLeerstandPhoto[],
  existing?: LeerstandProperties
): LeerstandInput => ({
  adresse: trimmed(adresse),
  zus_adressangabe: trimmed(draft.zus_adressangabe),
  flaeche: draft.flaecheId!,
  flaechengroesse: d.flaeche,
  kaltmiete: d.kaltmiete,
  geschosse: draft.geschosse!,
  rolltreppe: d.multiStorey ? draft.rolltreppe : undefined,
  personenaufzug: d.multiStorey ? draft.personenaufzug : undefined,
  lastenaufzug: d.multiStorey ? draft.lastenaufzug : undefined,
  vorherige_nutzungsart: draft.vorherige_nutzungsart!,
  vorherige_nutzung: trimmed(draft.vorherige_nutzung),
  gastronomie: draft.gastronomie!,
  gastronomie_begruendung: d.gastronomieJa
    ? trimmed(draft.gastronomie_begruendung)
    : undefined,
  ausstattung: trimmed(draft.ausstattung),
  sonstige_hinweise: trimmed(draft.sonstige_hinweise),
  quelle: draft.quelle!,
  link: d.link || undefined,
  verfuegbar: storedDatumOf(
    draft.verfuegbarModus,
    draft.verfuegbarMonat,
    existing?.verfuegbar
  ),
  leerstand_seit: storedDatumOf(
    draft.leerstandSeitModus,
    draft.leerstandSeitMonat,
    existing?.leerstand_seit
  ),
  ...nachnutzungInput(draft, d, lookups, existing),
  photos,
});

/** stored photos the user removed in this session */
export const removedPhotos = (
  existing: LeerstandProperties,
  initial: Draft,
  draft: Draft
) => {
  const ids = (d: Draft) =>
    new Set(
      Object.values(d.photos)
        .flat()
        .map((p) => p.id)
    );
  const shown = ids(initial);
  const kept = ids(draft);
  return existing.fotos.filter(
    (f) => shown.has(storedPhotoId(f)) && !kept.has(storedPhotoId(f))
  );
};
