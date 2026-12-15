import { useEffect, useRef, useState, type ReactNode } from "react";
import { DatePicker } from "antd";
import { Modal } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUpFromBracket,
  faArrowUpRightFromSquare,
  faCheck,
  faCircleCheck,
  faCircleExclamation,
  faLink,
  faLocationDot,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import dayjs, { type Dayjs } from "dayjs";
import type { LngLat, Utm } from "./helper/geo";
import type { BuildingInfo } from "./helper/leerstandHelper";
import {
  flaecheIdOfQm,
  formatEuro,
  kaltmieteProQm,
  kaltmieteProQmRange,
  isLinkReachable,
  parseLink,
} from "./helper/leerstandHelper";
import { fetchLocationInfo, type LocationInfo } from "./helper/locationInfo";
import { useIsDesktop } from "./hooks/useIsDesktop";
import {
  FOTO_ART_KEY,
  GASTRONOMIE_KEY,
  QUELLE_OPTIONS,
  byKey,
  idOfKey,
  type LookupEntry,
  type Lookups,
} from "./helper/lookups";
import { compressImage, uploadPhoto } from "./helper/photoUpload";
import {
  saveLeerstand,
  updateLeerstand,
  type LeerstandInput,
  type LeerstandPhoto,
  type LeerstandProperties,
  type NewLeerstandPhoto,
} from "./helper/leerstandApi";
import { describeError, describeErrorParts, inStep } from "./helper/request";
import { buildErrorReport } from "./helper/errorReport";
import { CopyReportButton } from "./components/CopyReportButton";
import { Chips, Field, Label, OptionList } from "./components/formPieces";
import {
  PhotoStep,
  type CapturedPhoto,
  type PhotoGroup,
} from "./components/PhotoStep";

export interface PlacedPoint {
  lngLat: LngLat;
  utm: Utm;
  /** ALKIS building that was tapped on the map */
  building?: BuildingInfo;
}

interface LeerstandFormProps {
  jwt: string;
  user: string;
  point: PlacedPoint;
  lookups: Lookups;
  existing?: LeerstandProperties;
  onSaved: (id: number) => void;
  onCancel: () => void;
}

type PhotoField = "fotosAussen" | "fotosLinks" | "fotosRechts" | "fotosInnen";

const PHOTO_GROUPS: PhotoGroup<PhotoField>[] = [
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

const SHOW_EXACT_FLAECHE = false;

type DatumModus = "sofort" | "unbekannt" | "monat";

const DATUM_OPTIONS: { value: DatumModus; label: string }[] = [
  { value: "sofort", label: "sofort (heute)" },
  { value: "monat", label: "Monat/Jahr" },
  { value: "unbekannt", label: "unbekannt" },
];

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

const datumText = (modus: DatumModus, monat: Dayjs | undefined) =>
  modus === "sofort"
    ? "sofort (heute)"
    : modus === "monat"
    ? monat?.format("MM/YYYY") ?? "Monat fehlt"
    : "unbekannt";

type NachnutzungAnlass = "leer" | "vermietet" | "zwischennutzung";

const ANLASS_OPTIONS: { value: NachnutzungAnlass; label: string }[] = [
  { value: "leer", label: "Noch leer" },
  { value: "vermietet", label: "Vermietet" },
  { value: "zwischennutzung", label: "Zwischennutzung" },
];

const ZWISCHENNUTZUNGSART_OPTIONS = [
  "Einzelhandel",
  "Gastronomie",
  "Dienstleistung - Handwerk",
  "Dienstleistung - Büro",
  "Praxisfläche/Gesundheit/Kosmetik",
  "Kunst-/Kulturangebot",
  "Versammlungsraum",
  "Sonstiges",
  "Unbekannt",
];

type MietvertragModus = "monat" | "unbefristet" | "unbekannt";

const MIETVERTRAG_OPTIONS: { value: MietvertragModus; label: string }[] = [
  { value: "monat", label: "Monat/Jahr" },
  { value: "unbefristet", label: "unbefristet" },
  { value: "unbekannt", label: "unbekannt" },
];

const mietvertragText = (
  modus: MietvertragModus | undefined,
  monat: Dayjs | undefined
) =>
  modus === "monat"
    ? monat?.format("MM/YYYY") ?? "Monat fehlt"
    : modus ?? "fehlt";

type Foerderung = "unbekannt" | "keine" | "gefoerdert";

const FOERDERUNG_OPTIONS: { value: Foerderung; label: string }[] = [
  { value: "unbekannt", label: "Unbekannt" },
  { value: "keine", label: "Keine Förderung" },
  { value: "gefoerdert", label: "Gefördert" },
];

const MONTH_FORMATS = ["MM/YYYY", "M/YYYY", "MM.YYYY", "M.YYYY", "MMYYYY"];

const DatumField = <M extends string>({
  label,
  options,
  modus,
  monat,
  onModus,
  onMonat,
  noFuture,
}: {
  label: string;
  options: { value: M; label: string }[];
  modus?: M;
  monat?: Dayjs;
  onModus: (modus: M) => void;
  onMonat: (monat: Dayjs | undefined) => void;
  noFuture?: boolean;
}) => (
  <>
    <Label required>{label}</Label>
    <Chips seg options={options} value={modus} onChange={onModus} />
    {modus === "monat" && (
      <div className="ls-cond ls-cond-month">
        <div className="ls-cond-title">Monat und Jahr</div>
        <DatePicker
          className="ls-month"
          picker="month"
          format={MONTH_FORMATS}
          placeholder="MM/JJJJ"
          disabledDate={
            noFuture ? (d) => d.isAfter(dayjs(), "month") : undefined
          }
          value={monat}
          onChange={(value) => onMonat(value ?? undefined)}
        />
      </div>
    )}
  </>
);

interface Draft {
  photos: Record<PhotoField, CapturedPhoto[]>;
  adresse?: string;
  zus_adressangabe: string;
  flaecheId?: number;
  /** as typed, a decimal comma is fine */
  flaeche: string;
  kaltmiete: string;
  geschosse?: number;
  rolltreppe?: number;
  personenaufzug?: number;
  lastenaufzug?: number;
  vorherige_nutzungsart?: number;
  vorherige_nutzung: string;
  gastronomie?: number;
  gastronomie_begruendung: string;
  ausstattung: string;
  sonstige_hinweise: string;
  quelle?: string;
  link: string;
  leerstandSeitModus: DatumModus;
  leerstandSeitMonat?: Dayjs;
  verfuegbarModus: DatumModus;
  verfuegbarMonat?: Dayjs;
  nachnutzungAnlass: NachnutzungAnlass;
  nachnutzungName: string;
  nachnutzungsart?: number;
  zwischennutzungsart?: string;
  mietvertragModus?: MietvertragModus;
  mietvertragMonat?: Dayjs;
  foerderung?: Foerderung;
  foerderprojekt: string;
  nachnutzungHinweise: string;
}

const STEPS = [
  {
    title: "Fotos vom Rundgang",
    hint: "Außen, links und rechts brauchen je mindestens ein Foto, innen ist freiwillig.",
  },
  {
    title: "Objekt und Fläche",
    hint: "Angaben zur Ladenfläche. Der Vorschlag aus ALKIS ist überschreibbar.",
  },
  {
    title: "Verfügbarkeit und Quelle",
    hint: "Seit wann steht die Fläche leer, wann ist sie frei und woher stammt die Information?",
  },
  {
    title: "Prüfen und speichern",
    hint: "Letzter Blick vor dem Speichern.",
  },
];

const NACHNUTZUNG_STEP = 3;

const EDIT_STEPS = [
  ...STEPS.slice(0, NACHNUTZUNG_STEP),
  {
    title: "Nachnutzung",
    hint: "Ist die Fläche vermietet oder zwischengenutzt, wird hier die Nachnutzung erfasst.",
  },
  ...STEPS.slice(NACHNUTZUNG_STEP),
];

const parseFlaeche = (text: string) => {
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

const trimmed = (text: string) =>
  text.trim() === "" ? undefined : text.trim();

const linkText = (href: string) => {
  const url = new URL(href);
  const rest = url.pathname + url.search + url.hash;
  return url.hostname.replace(/^www\./, "") + (rest === "/" ? "" : rest);
};

const lookupOptions = (entries: LookupEntry[]) =>
  entries.map((e) => ({ value: e.id, label: e.name }));

const nameOf = (entries: LookupEntry[], id?: number) =>
  entries.find((e) => e.id === id)?.name;

let photoCounter = 0;

const emptyDraft = (geschosse?: number): Draft => ({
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

const storedPhotoId = (photo: LeerstandPhoto) => `ls_foto_${photo.fotoId}`;

const draftFromExisting = (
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
  return {
    ...draft,
    adresse: existing.adresse ?? undefined,
    zus_adressangabe: existing.zus_adressangabe ?? "",
    flaecheId:
      existing.flaeche?.id ??
      flaecheIdOfQm(lookups.flaeche, existing.flaechengroesse),
    flaeche:
      existing.flaechengroesse != null
        ? String(existing.flaechengroesse).replace(".", ",")
        : "",
    kaltmiete:
      existing.kaltmiete != null
        ? String(existing.kaltmiete).replace(".", ",")
        : "",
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
  };
};

const sameDraft = (a: Draft, b: Draft) => {
  const {
    photos: pa,
    verfuegbarMonat: ma,
    leerstandSeitMonat: la,
    mietvertragMonat: na,
    ...ra
  } = a;
  const {
    photos: pb,
    verfuegbarMonat: mb,
    leerstandSeitMonat: lb,
    mietvertragMonat: nb,
    ...rb
  } = b;
  const photoIds = (photos: Draft["photos"]) =>
    PHOTO_GROUPS.map((g) => photos[g.name].map((p) => p.id).join(",")).join(
      "|"
    );
  return (
    photoIds(pa) === photoIds(pb) &&
    ma?.format("YYYY-MM") === mb?.format("YYYY-MM") &&
    la?.format("YYYY-MM") === lb?.format("YYYY-MM") &&
    na?.format("YYYY-MM") === nb?.format("YYYY-MM") &&
    (Object.keys(ra) as (keyof typeof ra)[]).every((k) => ra[k] === rb[k]) &&
    Object.keys(ra).length === Object.keys(rb).length
  );
};

export const LeerstandForm = ({
  jwt,
  user,
  point,
  lookups,
  existing,
  onSaved,
  onCancel,
}: LeerstandFormProps) => {
  const building = point.building;
  const suggestedStoreys = building?.geschosseOberirdisch ?? undefined;
  const editing = existing !== undefined;
  const title = editing ? "Leerstand bearbeiten" : "Leerstand erfassen";
  const steps = editing ? EDIT_STEPS : STEPS;

  const [step, setStep] = useState(0);
  const [initialDraft] = useState<Draft>(() =>
    existing
      ? draftFromExisting(existing, lookups)
      : emptyDraft(suggestedStoreys)
  );
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [info, setInfo] = useState<LocationInfo>();
  const [infoLoading, setInfoLoading] = useState(true);
  const [infoFailed, setInfoFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string>();
  const [saveError, setSaveError] = useState<{
    lead: string;
    reason: string;
    report: string;
  }>();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [linkBlurred, setLinkBlurred] = useState(false);
  const [linkCheck, setLinkCheck] = useState<{ url: string; ok: boolean }>();
  const bodyRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  const [activeSection, setActiveSection] = useState(0);
  // photo id -> public URL, so a retry after a failed save uploads nothing twice
  const uploaded = useRef(new Map<string, string>());
  const saveAttempts = useRef(0);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const gastronomieJaId = byKey(lookups.gastronomie, GASTRONOMIE_KEY.JA)?.id;
  const gastronomieJa =
    draft.gastronomie !== undefined && draft.gastronomie === gastronomieJaId;
  const multiStorey = (draft.geschosse ?? 0) > 1;
  const umgewidmet = editing && draft.nachnutzungAnlass !== "leer";
  const vermietet = draft.nachnutzungAnlass === "vermietet";
  const gefoerdert = draft.foerderung === "gefoerdert";
  const flaeche = parseFlaeche(draft.flaeche);
  const kaltmiete = parseEuro(draft.kaltmiete);
  const kaltmieteInvalid =
    draft.kaltmiete.trim() !== "" && kaltmiete === undefined;
  const link = parseLink(draft.link);
  const linkInvalid = link === undefined;
  const linkUnreachable = !!link && linkCheck?.url === link && !linkCheck.ok;
  const linkBad = linkInvalid || linkUnreachable;
  const showLinkError = (linkInvalid && linkBlurred) || linkUnreachable;
  const flaecheKlasse = lookups.flaeche.find((k) => k.id === draft.flaecheId);
  const proQm =
    flaeche !== undefined ? kaltmieteProQm(kaltmiete, flaeche) : undefined;
  const proQmText =
    proQm !== undefined
      ? formatEuro(proQm)
      : kaltmieteProQmRange(kaltmiete, flaecheKlasse);

  const setFlaecheId = (id: number) =>
    setDraft((d) => ({
      ...d,
      flaecheId: id,
      flaeche:
        flaecheIdOfQm(lookups.flaeche, parseFlaeche(d.flaeche)) === id
          ? d.flaeche
          : "",
    }));

  useEffect(() => {
    let cancelled = false;
    setInfoLoading(true);
    setInfoFailed(false);
    fetchLocationInfo(jwt, point.utm)
      .then((result) => {
        if (!cancelled) setInfo(result);
      })
      .catch((e) => {
        console.warn("[LEERSTAND] location info failed", e);
        if (!cancelled) {
          setInfo({});
          setInfoFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setInfoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jwt, point]);

  useEffect(() => {
    if (!isDesktop) bodyRef.current?.scrollTo({ top: 0 });
  }, [step, isDesktop]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!isDesktop || !el) return;
    const onScroll = () => {
      const top = el.getBoundingClientRect().top + 80;
      let current = 0;
      sectionRefs.current.forEach((s, i) => {
        if (s && s.getBoundingClientRect().top <= top) current = i;
      });
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
        current = steps.length - 1;
      }
      setActiveSection(current);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [isDesktop, steps]);

  useEffect(() => {
    if (!link) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void isLinkReachable(link).then((ok) => {
        if (!cancelled) setLinkCheck({ url: link, ok });
      });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [link]);

  // thumbnails are object URLs; free them when the dialog goes away
  useEffect(
    () => () => {
      Object.values(draftRef.current.photos)
        .flat()
        .forEach((photo) => {
          if (photo.file) URL.revokeObjectURL(photo.url);
        });
    },
    []
  );

  const addPhotos = (group: PhotoField, files: File[]) => {
    const max = PHOTO_GROUPS.find((g) => g.name === group)?.max ?? 0;
    const room = Math.max(0, max - draftRef.current.photos[group].length);
    const added = files.slice(0, room).map((file) => ({
      id: `p${(photoCounter += 1)}`,
      file,
      url: URL.createObjectURL(file),
    }));
    setDraft((d) => ({
      ...d,
      photos: {
        ...d.photos,
        [group]: [...d.photos[group], ...added].slice(0, max),
      },
    }));
  };

  const removePhoto = (group: PhotoField, id: string) => {
    const photo = draftRef.current.photos[group].find((p) => p.id === id);
    if (photo?.file) URL.revokeObjectURL(photo.url);
    uploaded.current.delete(id);
    setDraft((d) => ({
      ...d,
      photos: {
        ...d.photos,
        [group]: d.photos[group].filter((p) => p.id !== id),
      },
    }));
  };

  const missing: { label: string; step: number }[] = [];
  for (const group of PHOTO_GROUPS) {
    if (draft.photos[group.name].length < group.min) {
      missing.push({ label: `Foto ${group.label} fehlt`, step: 0 });
    }
  }
  if (flaecheKlasse === undefined)
    missing.push({ label: "Größe der Fläche fehlt", step: 1 });
  if (kaltmieteInvalid)
    missing.push({ label: "Nettokaltmiete ist keine gültige Zahl", step: 1 });
  if (draft.geschosse === undefined)
    missing.push({ label: "Anzahl Geschosse fehlt", step: 1 });
  if (
    multiStorey &&
    (draft.rolltreppe === undefined ||
      draft.personenaufzug === undefined ||
      draft.lastenaufzug === undefined)
  ) {
    missing.push({
      label: "Angaben zu Rolltreppe und Aufzügen fehlen",
      step: 1,
    });
  }
  if (draft.vorherige_nutzungsart === undefined) {
    missing.push({ label: "Vorherige Nutzungsart fehlt", step: 1 });
  }
  if (draft.gastronomie === undefined) {
    missing.push({ label: "Gastronomie-Einschätzung fehlt", step: 2 });
  }
  if (gastronomieJa && !trimmed(draft.gastronomie_begruendung)) {
    missing.push({ label: "Begründung Gastronomie fehlt", step: 2 });
  }
  if (draft.leerstandSeitModus === "monat" && !draft.leerstandSeitMonat) {
    missing.push({ label: "Monat des Leerstandsbeginns fehlt", step: 2 });
  }
  if (draft.verfuegbarModus === "monat" && !draft.verfuegbarMonat) {
    missing.push({ label: "Monat der Verfügbarkeit fehlt", step: 2 });
  }
  if (!draft.quelle) missing.push({ label: "Quelle fehlt", step: 2 });
  if (linkBad) missing.push({ label: "Link ist nicht gültig", step: 2 });
  if (umgewidmet) {
    const need = (label: string) =>
      missing.push({ label, step: NACHNUTZUNG_STEP });
    if (!trimmed(draft.nachnutzungName)) {
      need(vermietet ? "Neue Nutzung fehlt" : "Zwischennutzende*r fehlt");
    }
    if (vermietet ? !draft.nachnutzungsart : !draft.zwischennutzungsart) {
      need(vermietet ? "Nutzungsart fehlt" : "Zwischennutzungsart fehlt");
    }
    if (!draft.mietvertragModus) need("Mietvertrag bis fehlt");
    else if (draft.mietvertragModus === "monat" && !draft.mietvertragMonat) {
      need("Monat des Mietvertragsendes fehlt");
    }
    if (!draft.foerderung) need("Förderung fehlt");
    else if (gefoerdert && !trimmed(draft.foerderprojekt)) {
      need("Förderprojekt fehlt");
    }
  }

  const submit = async () => {
    if (missing.length > 0 || saving) return;
    setSaving(true);
    setSaveError(undefined);
    saveAttempts.current += 1;
    try {
      const jobs = PHOTO_GROUPS.flatMap((group) =>
        draft.photos[group.name].flatMap(({ id, file }) =>
          file
            ? [
                {
                  id,
                  file,
                  artId: idOfKey(lookups.fotoArt, group.artKey),
                  label: group.label,
                },
              ]
            : []
        )
      );
      const photos: NewLeerstandPhoto[] = [];
      let n = 0;
      for (const job of jobs) {
        n += 1;
        setProgress(`Foto ${n} von ${jobs.length} wird hochgeladen …`);
        let link = uploaded.current.get(job.id);
        if (!link) {
          const blob = await compressImage(job.file);
          link = await inStep(
            `beim Hochladen von Foto ${n} von ${jobs.length}`,
            () => uploadPhoto(jwt, blob)
          );
          uploaded.current.set(job.id, link);
        }
        photos.push({ link, artId: job.artId, beschreibung: job.label });
      }

      setProgress("Datensatz wird gespeichert …");
      const input: LeerstandInput = {
        adresse: trimmed(adresse),
        zus_adressangabe: trimmed(draft.zus_adressangabe),
        flaeche: draft.flaecheId!,
        flaechengroesse: flaeche,
        kaltmiete,
        geschosse: draft.geschosse!,
        rolltreppe: multiStorey ? draft.rolltreppe : undefined,
        personenaufzug: multiStorey ? draft.personenaufzug : undefined,
        lastenaufzug: multiStorey ? draft.lastenaufzug : undefined,
        vorherige_nutzungsart: draft.vorherige_nutzungsart!,
        vorherige_nutzung: trimmed(draft.vorherige_nutzung),
        gastronomie: draft.gastronomie!,
        gastronomie_begruendung: gastronomieJa
          ? trimmed(draft.gastronomie_begruendung)
          : undefined,
        ausstattung: trimmed(draft.ausstattung),
        sonstige_hinweise: trimmed(draft.sonstige_hinweise),
        quelle: draft.quelle!,
        link: link || undefined,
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
        photos,
      };
      if (existing) {
        const keptIds = new Set(
          Object.values(draft.photos)
            .flat()
            .map((p) => p.id)
        );
        const shownIds = new Set(
          Object.values(initialDraft.photos)
            .flat()
            .map((p) => p.id)
        );
        const removed = existing.fotos.filter(
          (f) =>
            shownIds.has(storedPhotoId(f)) && !keptIds.has(storedPhotoId(f))
        );
        await updateLeerstand(jwt, user, existing, input, removed);
        onSaved(existing.id);
      } else {
        onSaved(await saveLeerstand(jwt, user, { ...input, utm: point.utm }));
      }
    } catch (e) {
      console.error("[LEERSTAND] save failed", e);
      const parts = describeErrorParts(e);
      setSaveError({
        ...parts,
        report: saveErrorReport(e, describeError(e)),
      });
    } finally {
      setSaving(false);
      setProgress(undefined);
    }
  };

  const saveErrorReport = (error: unknown, message: string) => {
    const files = PHOTO_GROUPS.flatMap((g) =>
      draft.photos[g.name].flatMap((p) => p.file ?? [])
    );
    const megabytes = files.reduce((sum, f) => sum + f.size, 0) / 1_000_000;
    return buildErrorReport({
      action: editing
        ? `Leerstand ${existing.id} ändern`
        : "Leerstand speichern",
      message,
      error,
      user,
      jwt,
      context: {
        "Save attempt": saveAttempts.current,
        Photos: `${files.length} new (${PHOTO_GROUPS.map(
          (g) => `${g.short} ${draft.photos[g.name].length}`
        ).join(", ")}), ${megabytes.toFixed(1)} MB before compression`,
        "Photos uploaded": `${uploaded.current.size} of ${files.length}`,
        Location: `${point.utm.map(Math.round).join(", ")} (EPSG:25832)`,
      },
    });
  };

  const dirty = !sameDraft(draft, initialDraft);

  const cancel = () => {
    if (saving) return;
    if (dirty) setConfirmCancel(true);
    else onCancel();
  };

  const back = () => {
    if (step === 0) cancel();
    else setStep(step - 1);
  };

  const last = step === steps.length - 1;
  const next = () => {
    if (last) submit();
    else setStep(step + 1);
  };

  const adresseLoading = infoLoading && !building?.mainAddress;
  const suggestedAdresse =
    building?.addresses[0] ??
    building?.mainAddress ??
    (info?.address
      ? `${info.address.street} ${info.address.number}`.trim()
      : undefined);
  const adresse = draft.adresse ?? suggestedAdresse ?? "";
  const buildingAddresses = building?.addresses ?? [];
  const adresseIsSuggestion =
    suggestedAdresse !== undefined && adresse.trim() === suggestedAdresse;

  const buildingText = building
    ? [
        building.funktion,
        building.geschosseOberirdisch != null
          ? `${building.geschosseOberirdisch} Geschosse`
          : null,
        building.grundflaeche != null
          ? `Grundfläche ${Math.round(building.grundflaeche)} m²`
          : null,
      ]
        .filter(Boolean)
        .join(", ")
    : "–";

  const FEHLT = "fehlt";
  const summary: { k: string; v: ReactNode; miss?: boolean }[] = [
    {
      k: "Adresse",
      v:
        draft.adresse === undefined && adresseLoading
          ? "wird gesucht …"
          : trimmed(adresse) ?? "–",
    },
    {
      k: "Stadtbezirk",
      v: infoLoading ? "wird ermittelt …" : info?.stadtbezirk ?? "–",
    },
    { k: "ALKIS-Gebäude", v: buildingText },
    { k: "Zusatz", v: trimmed(draft.zus_adressangabe) ?? "–" },
    {
      k: "Fotos",
      v: PHOTO_GROUPS.map(
        (g) => `${draft.photos[g.name].length} ${g.short.toLowerCase()}`
      ).join(" · "),
    },
    {
      k: "Fläche",
      v:
        flaecheKlasse === undefined
          ? FEHLT
          : flaeche !== undefined
          ? `${flaeche.toLocaleString("de-DE")} m² (${flaecheKlasse.name})`
          : flaecheKlasse.name,
      miss: flaecheKlasse === undefined,
    },
    {
      k: "Nettokaltmiete",
      v: kaltmieteInvalid
        ? "ungültig"
        : kaltmiete !== undefined
        ? formatEuro(kaltmiete) +
          (proQmText !== undefined ? ` (${proQmText} pro m²)` : "")
        : "–",
      miss: kaltmieteInvalid,
    },
    {
      k: "Geschosse",
      v:
        draft.geschosse === undefined
          ? FEHLT
          : String(draft.geschosse) +
            (multiStorey
              ? ` · Rolltreppe ${
                  nameOf(lookups.vorhanden, draft.rolltreppe) ?? "?"
                }` +
                `, Personenaufzug ${
                  nameOf(lookups.vorhanden, draft.personenaufzug) ?? "?"
                }` +
                `, Lastenaufzug ${
                  nameOf(lookups.vorhanden, draft.lastenaufzug) ?? "?"
                }`
              : ""),
      miss: draft.geschosse === undefined,
    },
    {
      k: "Nutzungsart",
      v: nameOf(lookups.nutzungsart, draft.vorherige_nutzungsart) ?? FEHLT,
      miss: draft.vorherige_nutzungsart === undefined,
    },
    { k: "Vorherige Nutzung", v: trimmed(draft.vorherige_nutzung) ?? "–" },
    {
      k: "Gastronomie",
      v:
        draft.gastronomie === undefined
          ? FEHLT
          : gastronomieJa
          ? `${nameOf(lookups.gastronomie, draft.gastronomie)}: ${
              trimmed(draft.gastronomie_begruendung) ?? "Begründung fehlt"
            }`
          : nameOf(lookups.gastronomie, draft.gastronomie) ?? "–",
      miss:
        draft.gastronomie === undefined ||
        (gastronomieJa && !trimmed(draft.gastronomie_begruendung)),
    },
    {
      k: "Leerstand seit",
      v: datumText(draft.leerstandSeitModus, draft.leerstandSeitMonat),
      miss: draft.leerstandSeitModus === "monat" && !draft.leerstandSeitMonat,
    },
    {
      k: "Verfügbar",
      v: datumText(draft.verfuegbarModus, draft.verfuegbarMonat),
      miss: draft.verfuegbarModus === "monat" && !draft.verfuegbarMonat,
    },
    { k: "Quelle", v: draft.quelle ?? FEHLT, miss: !draft.quelle },
  ];
  if (linkBad) summary.push({ k: "Link", v: "ungültig", miss: true });
  else if (link) {
    summary.push({
      k: "Link",
      v: (
        <a href={link} target="_blank" rel="noreferrer">
          {linkText(link)}
        </a>
      ),
    });
  }
  if (trimmed(draft.ausstattung))
    summary.push({ k: "Ausstattung", v: draft.ausstattung.trim() });
  if (trimmed(draft.sonstige_hinweise)) {
    summary.push({ k: "Sonstige Hinweise", v: draft.sonstige_hinweise.trim() });
  }
  if (editing) {
    summary.push({
      k: "Nachnutzung",
      v:
        ANLASS_OPTIONS.find((o) => o.value === draft.nachnutzungAnlass)
          ?.label ?? "–",
    });
  }
  if (umgewidmet) {
    const art = vermietet
      ? nameOf(lookups.nutzungsart, draft.nachnutzungsart)
      : draft.zwischennutzungsart;
    summary.push(
      {
        k: vermietet ? "Neue Nutzung" : "Zwischennutzende*r",
        v: trimmed(draft.nachnutzungName) ?? FEHLT,
        miss: !trimmed(draft.nachnutzungName),
      },
      {
        k: vermietet ? "Neue Nutzungsart" : "Zwischennutzungsart",
        v: art ?? FEHLT,
        miss: !art,
      },
      {
        k: "Mietvertrag bis",
        v: mietvertragText(draft.mietvertragModus, draft.mietvertragMonat),
        miss:
          !draft.mietvertragModus ||
          (draft.mietvertragModus === "monat" && !draft.mietvertragMonat),
      },
      {
        k: "Förderung",
        v: !draft.foerderung
          ? FEHLT
          : gefoerdert
          ? `Gefördert: ${
              trimmed(draft.foerderprojekt) ?? "Förderprojekt fehlt"
            }`
          : FOERDERUNG_OPTIONS.find((o) => o.value === draft.foerderung)
              ?.label ?? "–",
        miss:
          !draft.foerderung || (gefoerdert && !trimmed(draft.foerderprojekt)),
      }
    );
    if (trimmed(draft.nachnutzungHinweise)) {
      summary.push({
        k: "Hinweise zur Nachnutzung",
        v: draft.nachnutzungHinweise.trim(),
      });
    }
  }

  const vorhandenOptions = lookupOptions(lookups.vorhanden);

  const stepLabel = `Schritt ${step + 1} von ${steps.length}`;

  const goTo = (index: number) => {
    if (isDesktop) {
      sectionRefs.current[index]?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } else {
      setStep(index);
    }
  };

  const missingIn = (index: number) =>
    missing.filter((m) => m.step === index).length;

  const photosContent = (
    <PhotoStep
      groups={PHOTO_GROUPS}
      photos={draft.photos}
      onAdd={addPhotos}
      onRemove={removePhoto}
      slots={isDesktop}
    />
  );

  const objektContent = (
    <div className="ls-form">
      <Field full>
        <Label required>Größe der Fläche in m²</Label>
        <Chips
          grid
          options={lookupOptions(lookups.flaeche)}
          value={draft.flaecheId}
          onChange={setFlaecheId}
        />
      </Field>

      {SHOW_EXACT_FLAECHE && (
        <Field>
          <Label htmlFor="ls-flaeche">Genaue Größe in m²</Label>
          <input
            id="ls-flaeche"
            className="ls-inp ls-inp-short"
            inputMode="decimal"
            placeholder="optional"
            value={draft.flaeche}
            onChange={(e) => set("flaeche", e.target.value)}
          />
        </Field>
      )}

      <Field>
        <Label htmlFor="ls-kaltmiete">Nettokaltmiete in € pro Monat</Label>
        <div className="ls-inp-unit ls-inp-short">
          <input
            id="ls-kaltmiete"
            className={"ls-inp" + (kaltmieteInvalid ? " ls-inp-bad" : "")}
            inputMode="decimal"
            placeholder="optional"
            value={draft.kaltmiete}
            onChange={(e) => set("kaltmiete", e.target.value)}
          />
        </div>
        <div className={"ls-help" + (kaltmieteInvalid ? " ls-help-bad" : "")}>
          {kaltmieteInvalid ? (
            "Keine gültige Zahl"
          ) : (
            <>
              Pro m²: <b>{proQmText ?? "–"}</b>
            </>
          )}
        </div>
      </Field>

      <Field>
        <Label required>Anzahl Geschosse (Ladenfläche)</Label>
        <div className="ls-stepper">
          <button
            type="button"
            className="ls-btn ls-act"
            aria-label="Ein Geschoss weniger"
            onClick={() =>
              set("geschosse", Math.max(1, (draft.geschosse ?? 1) - 1))
            }
          >
            −
          </button>
          <input
            className="ls-stepper-val"
            inputMode="numeric"
            aria-label="Anzahl Geschosse"
            placeholder="–"
            value={draft.geschosse ?? ""}
            onChange={(e) => {
              const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
              set("geschosse", isNaN(n) || n < 1 ? undefined : n);
            }}
            onFocus={(e) => e.target.select()}
          />
          <button
            type="button"
            className="ls-btn ls-act"
            aria-label="Ein Geschoss mehr"
            onClick={() => set("geschosse", (draft.geschosse ?? 0) + 1)}
          >
            +
          </button>
        </div>
        {suggestedStoreys != null && (
          <div className="ls-help">
            Vorschlag aus ALKIS: {suggestedStoreys} oberirdische{" "}
            {suggestedStoreys === 1 ? "Geschoss" : "Geschosse"} des Gebäudes.
          </div>
        )}
      </Field>

      {multiStorey && (
        <Field full>
          <div className="ls-cond ls-cond-rows">
            <div className="ls-cond-note">
              Weil die Ladenfläche über mehr als ein Geschoss geht, brauchen wir
              noch drei Angaben.
            </div>
            <div className="ls-cond-title">Rolltreppe</div>
            <Chips
              seg
              options={vorhandenOptions}
              value={draft.rolltreppe}
              onChange={(v) => set("rolltreppe", v)}
            />
            <div className="ls-cond-title">Personenaufzug</div>
            <Chips
              seg
              options={vorhandenOptions}
              value={draft.personenaufzug}
              onChange={(v) => set("personenaufzug", v)}
            />
            <div className="ls-cond-title">Lastenaufzug</div>
            <Chips
              seg
              options={vorhandenOptions}
              value={draft.lastenaufzug}
              onChange={(v) => set("lastenaufzug", v)}
            />
          </div>
        </Field>
      )}

      <Field full>
        <Label required>Vorherige Nutzungsart</Label>
        <OptionList
          options={lookupOptions(lookups.nutzungsart)}
          value={draft.vorherige_nutzungsart}
          onChange={(v) => set("vorherige_nutzungsart", v)}
        />
      </Field>

      <Field>
        <Label htmlFor="ls-vornutzung">Vorherige Nutzung (Name/Firma)</Label>
        <input
          id="ls-vornutzung"
          className="ls-inp"
          placeholder="optional"
          value={draft.vorherige_nutzung}
          onChange={(e) => set("vorherige_nutzung", e.target.value)}
        />
      </Field>

      <Field>
        <Label htmlFor="ls-adresse">Adresse</Label>
        <input
          id="ls-adresse"
          className="ls-inp"
          placeholder={
            draft.adresse === undefined && adresseLoading
              ? "wird gesucht …"
              : "Straße und Hausnummer"
          }
          value={adresse}
          onChange={(e) => set("adresse", e.target.value)}
        />
        <div className="ls-help">
          {draft.adresse === undefined && adresseLoading ? (
            "Adresse wird gesucht …"
          ) : suggestedAdresse === undefined ? (
            infoFailed ? (
              "Die Adresse konnte nicht geladen werden. Bitte geben Sie eine von Hand ein."
            ) : (
              "Es wurde keine Adresse gefunden. Bitte geben Sie eine von Hand ein."
            )
          ) : buildingAddresses.length > 1 ? (
            "Mehrere Adressen am Standort, bitte auswählen:"
          ) : adresseIsSuggestion ? (
            "Aus dem Standort ermittelt"
          ) : (
            <>
              Adresse am Standort: {suggestedAdresse}{" "}
              <button
                type="button"
                className="ls-help-link"
                onClick={() => set("adresse", undefined)}
              >
                übernehmen
              </button>
            </>
          )}
        </div>
        {buildingAddresses.length > 1 && (
          <div className="ls-addr-chips">
            {buildingAddresses.map((a) => (
              <button
                key={a}
                type="button"
                className="ls-chip ls-chip-sm"
                aria-pressed={adresse.trim() === a}
                onClick={() =>
                  set("adresse", a === suggestedAdresse ? undefined : a)
                }
              >
                {a}
              </button>
            ))}
          </div>
        )}
      </Field>

      <Field full>
        <Label htmlFor="ls-zusatz">Zusätzliche Adressangabe</Label>
        <input
          id="ls-zusatz"
          className="ls-inp"
          placeholder="z. B. 1. OG im Einkaufszentrum, links"
          value={draft.zus_adressangabe}
          onChange={(e) => set("zus_adressangabe", e.target.value)}
        />
      </Field>
    </div>
  );

  const verfuegbarContent = (
    <div className="ls-form">
      <Field full>
        <Label required>Für Gastronomie interessant?</Label>
        <Chips
          seg
          options={lookupOptions(lookups.gastronomie)}
          value={draft.gastronomie}
          onChange={(v) => set("gastronomie", v)}
        />
        {gastronomieJa && (
          <div className="ls-cond">
            <label
              className="ls-cond-title ls-cond-label"
              htmlFor="ls-begruendung"
            >
              Begründung <span className="ls-req">Pflicht</span>
            </label>
            <textarea
              id="ls-begruendung"
              className="ls-inp"
              rows={3}
              placeholder="Warum eignet sich die Fläche für Gastronomie?"
              value={draft.gastronomie_begruendung}
              onChange={(e) => set("gastronomie_begruendung", e.target.value)}
            />
          </div>
        )}
      </Field>

      <Field>
        <DatumField
          label="Leerstand seit"
          options={DATUM_OPTIONS}
          modus={draft.leerstandSeitModus}
          monat={draft.leerstandSeitMonat}
          onModus={(v) => set("leerstandSeitModus", v)}
          onMonat={(v) => set("leerstandSeitMonat", v)}
          noFuture
        />
      </Field>

      <Field>
        <DatumField
          label="Verfügbar seit/ab"
          options={DATUM_OPTIONS}
          modus={draft.verfuegbarModus}
          monat={draft.verfuegbarMonat}
          onModus={(v) => set("verfuegbarModus", v)}
          onMonat={(v) => set("verfuegbarMonat", v)}
        />
      </Field>

      <Field full>
        <Label required>Quelle</Label>
        <OptionList
          options={QUELLE_OPTIONS.map((q) => ({ value: q, label: q }))}
          value={draft.quelle}
          onChange={(v) => set("quelle", v)}
        />
      </Field>

      <Field full>
        <Label htmlFor="ls-link">Link</Label>
        <div className="ls-inp-wrap">
          <FontAwesomeIcon icon={faLink} className="ls-inp-lead" />
          <input
            id="ls-link"
            className={"ls-inp" + (showLinkError ? " ls-inp-bad" : "")}
            type="url"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="optional"
            aria-invalid={showLinkError}
            aria-describedby={showLinkError ? "ls-link-help" : undefined}
            value={draft.link}
            onChange={(e) => set("link", e.target.value)}
            onBlur={() => {
              setLinkBlurred(true);
              if (link) set("link", link);
            }}
          />
          {link && !linkUnreachable && (
            <a
              className="ls-inp-trail"
              href={link}
              target="_blank"
              rel="noreferrer"
              title="Link in neuem Tab öffnen"
            >
              öffnen
              <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
            </a>
          )}
        </div>
        {showLinkError && (
          <div id="ls-link-help" className="ls-help ls-help-bad">
            Der eingegebene Link ist nicht gültig
          </div>
        )}
      </Field>

      <Field>
        <Label htmlFor="ls-ausstattung">Ausstattung</Label>
        <textarea
          id="ls-ausstattung"
          className="ls-inp"
          rows={3}
          placeholder="optional"
          value={draft.ausstattung}
          onChange={(e) => set("ausstattung", e.target.value)}
        />
      </Field>

      <Field>
        <Label htmlFor="ls-hinweise">Sonstige Hinweise</Label>
        <textarea
          id="ls-hinweise"
          className="ls-inp"
          rows={3}
          placeholder="optional"
          value={draft.sonstige_hinweise}
          onChange={(e) => set("sonstige_hinweise", e.target.value)}
        />
      </Field>
    </div>
  );

  const nachnutzungContent = (
    <div className="ls-form">
      <Field full>
        <Label required>Status</Label>
        <Chips
          seg
          options={ANLASS_OPTIONS}
          value={draft.nachnutzungAnlass}
          onChange={(v) => set("nachnutzungAnlass", v)}
        />
      </Field>

      {umgewidmet && (
        <>
          <Field>
            <Label htmlFor="ls-nn-name" required>
              {vermietet ? "Neue Nutzung (Name/Firma)" : "Zwischennutzende*r"}
            </Label>
            <input
              id="ls-nn-name"
              className="ls-inp"
              value={draft.nachnutzungName}
              onChange={(e) => set("nachnutzungName", e.target.value)}
            />
          </Field>

          <Field>
            <DatumField
              label="Mietvertrag bis"
              options={MIETVERTRAG_OPTIONS}
              modus={draft.mietvertragModus}
              monat={draft.mietvertragMonat}
              onModus={(v) => set("mietvertragModus", v)}
              onMonat={(v) => set("mietvertragMonat", v)}
            />
          </Field>

          <Field full>
            <Label required>
              {vermietet ? "Nutzungsart" : "Zwischennutzungsart"}
            </Label>
            {vermietet ? (
              <OptionList
                options={lookupOptions(lookups.nutzungsart)}
                value={draft.nachnutzungsart}
                onChange={(v) => set("nachnutzungsart", v)}
              />
            ) : (
              <OptionList
                options={ZWISCHENNUTZUNGSART_OPTIONS.map((a) => ({
                  value: a,
                  label: a,
                }))}
                value={draft.zwischennutzungsart}
                onChange={(v) => set("zwischennutzungsart", v)}
              />
            )}
          </Field>

          <Field full>
            <Label required>Förderung</Label>
            <Chips
              seg
              options={FOERDERUNG_OPTIONS}
              value={draft.foerderung}
              onChange={(v) => set("foerderung", v)}
            />
            {gefoerdert && (
              <div className="ls-cond">
                <label
                  className="ls-cond-title ls-cond-label"
                  htmlFor="ls-foerderprojekt"
                >
                  Über Förderprojekt <span className="ls-req">Pflicht</span>
                </label>
                <input
                  id="ls-foerderprojekt"
                  className="ls-inp"
                  placeholder="Name des Förderprojekts"
                  value={draft.foerderprojekt}
                  onChange={(e) => set("foerderprojekt", e.target.value)}
                />
              </div>
            )}
          </Field>

          <Field full>
            <Label htmlFor="ls-nn-hinweise">
              Sonstige Hinweise zur Nachnutzung
            </Label>
            <textarea
              id="ls-nn-hinweise"
              className="ls-inp"
              rows={3}
              placeholder="optional"
              value={draft.nachnutzungHinweise}
              onChange={(e) => set("nachnutzungHinweise", e.target.value)}
            />
            <div className="ls-wiz-meta">
              Erfasser und Datum der Nachnutzung setzt die App beim Speichern:{" "}
              {user}, heute.
            </div>
          </Field>
        </>
      )}
    </div>
  );

  const pruefenContent = (
    <div>
      {missing.length > 0 ? (
        <div className="ls-note ls-note-bad ls-missing">
          <div className="ls-missing-title">
            {missing.length === 1
              ? "Eine Pflichtangabe fehlt noch"
              : `${missing.length} Pflichtangaben fehlen noch`}
          </div>
          {missing.map((m) => (
            <button
              key={m.label}
              type="button"
              className="ls-missing-item"
              onClick={() => goTo(m.step)}
            >
              <span>{m.label}</span>
              <span>Schritt {m.step + 1}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="ls-note ls-note-ok ls-missing">
          <FontAwesomeIcon icon={faCircleCheck} />
          Alle Pflichtangaben sind vollständig.
        </div>
      )}
      <div className="ls-rows">
        {summary.map((row) => (
          <div key={row.k} className="ls-row">
            <div className="ls-row-k">{row.k}</div>
            <div className={"ls-row-v" + (row.miss ? " ls-miss" : "")}>
              {row.v}
            </div>
          </div>
        ))}
      </div>
      <div className="ls-wiz-meta">
        {editing
          ? `Erfasst von ${
              existing.erfasser ?? "?"
            }. Die letzte Änderung setzt die App beim Speichern: ${user}, heute.`
          : `Erfasser und Zeitstempel setzt die App beim Speichern: ${user}, heute.`}
      </div>
    </div>
  );

  const contents = editing
    ? [
        photosContent,
        objektContent,
        verfuegbarContent,
        nachnutzungContent,
        pruefenContent,
      ]
    : [photosContent, objektContent, verfuegbarContent, pruefenContent];

  const progressNote = saving && progress && (
    <div className="ls-note ls-note-info">
      <FontAwesomeIcon icon={faArrowUpFromBracket} />
      {progress}
    </div>
  );

  const errorNote = saveError && !saving && (
    <div className="ls-note ls-note-bad" role="alert">
      <div>
        {saveError.lead}: <strong>{saveError.reason}.</strong>
      </div>
      <div className="ls-note-hint">
        Die Eingaben bleiben erhalten, bitte erneut versuchen.
      </div>
      <CopyReportButton report={saveError.report} />
    </div>
  );

  const confirmSheet = confirmCancel && (
    <div className="ls-wiz-confirm">
      <div className="ls-wiz-confirm-sheet">
        <div className="ls-wiz-confirm-title">
          {editing ? "Änderungen verwerfen?" : "Erfassung verwerfen?"}
        </div>
        <div className="ls-wiz-confirm-text">
          {editing
            ? "Die App speichert nichts zwischen. Die Änderungen gehen verloren, der gespeicherte Leerstand bleibt unverändert."
            : "Die App speichert nichts zwischen. Fotos und Angaben dieser Erfassung gehen verloren."}
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            className="ls-btn ls-sec"
            style={{ flex: 1 }}
            onClick={onCancel}
          >
            Verwerfen
          </button>
          <button
            type="button"
            className="ls-btn ls-pri"
            style={{ flex: 1 }}
            onClick={() => setConfirmCancel(false)}
          >
            {editing ? "Weiter bearbeiten" : "Weiter erfassen"}
          </button>
        </div>
      </div>
    </div>
  );

  if (isDesktop) {
    const shownAdresse =
      trimmed(adresse) ??
      (draft.adresse === undefined && adresseLoading
        ? "Adresse wird gesucht …"
        : "–");
    return (
      <Modal
        show
        centered
        onHide={cancel}
        backdrop="static"
        keyboard={!saving}
        enforceFocus={false}
        className="ls-wizc"
        backdropClassName="ls-wizc-backdrop"
        dialogClassName="ls-wizc-dialog"
        aria-label={title}
      >
        <header className="ls-wizc-hd">
          <div className="ls-wizc-titles">
            <div className="ls-wizc-title">{title}</div>
            <div className="ls-wizc-sub">
              <FontAwesomeIcon icon={faLocationDot} />
              <span>{shownAdresse}</span>
            </div>
          </div>
          <button
            type="button"
            className="ls-wizc-x"
            onClick={cancel}
            disabled={saving}
            aria-label={
              editing ? "Bearbeiten abbrechen" : "Erfassung abbrechen"
            }
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </header>

        <div className="ls-wizc-wrap">
          <nav className="ls-wizc-nav" aria-label="Abschnitte">
            {steps.map((s, i) => {
              const n = missingIn(i);
              const isLast = i === steps.length - 1;
              const done = isLast ? missing.length === 0 : n === 0;
              return (
                <button
                  key={s.title}
                  type="button"
                  className={i === activeSection ? "ls-on" : undefined}
                  aria-current={i === activeSection ? "step" : undefined}
                  onClick={() => goTo(i)}
                >
                  <span>{s.title}</span>
                  {done ? (
                    <FontAwesomeIcon
                      icon={faCheck}
                      className="ls-wizc-ok"
                      aria-label="vollständig"
                    />
                  ) : (
                    n > 0 && (
                      <span
                        className="ls-wizc-n"
                        aria-label={`${n} Pflichtangaben fehlen`}
                      >
                        {n}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </nav>

          <div className="ls-wizc-scroll" ref={bodyRef}>
            {steps.map((s, i) => (
              <section
                key={s.title}
                className="ls-wizc-sec"
                ref={(el) => (sectionRefs.current[i] = el)}
              >
                <h3>{s.title}</h3>
                <div className="ls-wizc-hint">{s.hint}</div>
                {contents[i]}
              </section>
            ))}
          </div>
        </div>

        {errorNote && <div className="ls-wizc-alert">{errorNote}</div>}

        <footer className="ls-wizc-ft">
          {saving ? (
            <span className="ls-wizc-status ls-wizc-status-busy">
              <FontAwesomeIcon icon={faArrowUpFromBracket} />
              {progress ?? "Speichert …"}
            </span>
          ) : missing.length > 0 ? (
            <button
              type="button"
              className="ls-wizc-status ls-wizc-status-bad"
              onClick={() => goTo(missing[0].step)}
            >
              <FontAwesomeIcon icon={faCircleExclamation} />
              {missing.length === 1
                ? "Eine Pflichtangabe fehlt noch"
                : `${missing.length} Pflichtangaben fehlen noch`}
            </button>
          ) : (
            <span className="ls-wizc-status ls-wizc-status-ok">
              <FontAwesomeIcon icon={faCheck} /> Alle Pflichtangaben sind
              vollständig.
            </span>
          )}
          <span className="ls-spacer" />
          <button
            type="button"
            className="ls-btn ls-sec"
            onClick={cancel}
            disabled={saving}
          >
            Abbrechen
          </button>
          <button
            type="button"
            className="ls-btn ls-pri"
            onClick={submit}
            disabled={saving || missing.length > 0}
          >
            {saving ? "Speichert …" : "Speichern"}
          </button>
        </footer>

        {confirmSheet}
      </Modal>
    );
  }

  return (
    <div className="ls-wiz-backdrop">
      <div
        className="ls-wiz"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="ls-wiz-hd">
          <div className="ls-wiz-hd-top">
            <button
              type="button"
              className="ls-wiz-x"
              onClick={cancel}
              disabled={saving}
              aria-label={
                editing ? "Bearbeiten abbrechen" : "Erfassung abbrechen"
              }
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
            <span className="ls-wiz-step">{stepLabel}</span>
            <span style={{ width: 40 }} />
          </div>
          <div className="ls-wiz-bars">
            {steps.map((s, i) => (
              <i key={s.title} className={i <= step ? "ls-on" : undefined} />
            ))}
          </div>
          <h2 className="ls-wiz-title">{steps[step].title}</h2>
          <div className="ls-wiz-hint">{steps[step].hint}</div>
        </div>

        <div className="ls-wiz-body" ref={bodyRef}>
          {contents[step]}
        </div>

        {progressNote && <div className="ls-wiz-status">{progressNote}</div>}
        {errorNote && <div className="ls-wiz-status">{errorNote}</div>}

        <div className="ls-wiz-foot">
          <button
            type="button"
            className="ls-btn ls-sec"
            onClick={back}
            disabled={saving}
          >
            {step === 0 ? "Abbrechen" : "Zurück"}
          </button>
          <button
            type="button"
            className="ls-btn ls-pri"
            onClick={next}
            disabled={saving || (last && missing.length > 0)}
          >
            {!last
              ? "Weiter"
              : missing.length > 0
              ? "Erst Pflichtangaben"
              : saving
              ? "Speichert …"
              : "Speichern"}
          </button>
        </div>

        {confirmSheet}
      </div>
    </div>
  );
};
