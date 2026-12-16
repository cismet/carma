import type { ReactNode } from "react";
import type { Dayjs } from "dayjs";

export type PhotoField =
  | "fotosAussen"
  | "fotosLinks"
  | "fotosRechts"
  | "fotosInnen";

export interface CapturedPhoto {
  id: string;
  file?: File;
  /** object URL for the thumbnail, revoked by the form */
  url: string;
}

export interface PhotoGroup<K extends string = string> {
  name: K;
  /** short name in the summary */
  short: string;
  label: string;
  artKey: number;
  min: number;
  max: number;
}

export type DatumModus = "sofort" | "unbekannt" | "monat";
export type NachnutzungAnlass = "leer" | "vermietet" | "zwischennutzung";
export type MietvertragModus = "monat" | "unbefristet" | "unbekannt";

export interface Option<T> {
  value: T;
  label: string;
}

export interface Draft {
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
  /** ids of ls_nachnutzungsart, ls_zwischennutzungsart and ls_foerderung */
  nachnutzungsart?: number;
  zwischennutzungsart?: number;
  mietvertragModus?: MietvertragModus;
  mietvertragMonat?: Dayjs;
  foerderung?: number;
  foerderprojekt: string;
  nachnutzungHinweise: string;
}

/** draft keys that hold free text */
export type DraftTextKey = {
  [K in keyof Draft]-?: Draft[K] extends string ? K : never;
}[keyof Draft];

export type StepKey =
  | "fotos"
  | "objekt"
  | "verfuegbar"
  | "nachnutzung"
  | "pruefen";

export interface WizardStep {
  key: StepKey;
  title: string;
  hint: string;
  /** only shown when editing an existing Leerstand */
  editOnly?: boolean;
}

export interface ReviewRow {
  k: string;
  v: ReactNode;
  /** step that holds the inputs, needed when the row can be missing */
  step?: StepKey;
  /** labels of the required inputs this row still lacks */
  missing?: string[];
}

export interface MissingEntry {
  label: string;
  /** index into the shown steps */
  step: number;
}
