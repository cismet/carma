import { formatEuro } from "../helper/leerstandHelper";
import type { Draft, MissingEntry, ReviewRow, WizardStep } from "../types/form";
import type { BuildingInfo, LocationInfo } from "../types/location";
import type { Lookups } from "../types/lookups";
import {
  ANLASS_OPTIONS,
  AUFZUG_FIELDS,
  PHOTO_GROUPS,
  datumText,
  labelOf,
  linkText,
  mietvertragText,
  nameOf,
  trimmed,
  type Derived,
} from "./draft";

const FEHLT = "fehlt";

/** labels of the checks that fail */
const need = (...checks: [failed: boolean, label: string][]) =>
  checks.filter(([failed]) => failed).map(([, label]) => label);

const buildingText = (building?: BuildingInfo) =>
  building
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

interface ReviewInput {
  draft: Draft;
  d: Derived;
  lookups: Lookups;
  editing: boolean;
  adresse: string;
  adresseSearching: boolean;
  info?: LocationInfo;
  infoLoading: boolean;
  building?: BuildingInfo;
}

/** summary rows of the last step; each row also names the required inputs it lacks */
export const buildReview = ({
  draft,
  d,
  lookups,
  editing,
  adresse,
  adresseSearching,
  info,
  infoLoading,
  building,
}: ReviewInput): ReviewRow[] => {
  const gastronomie = nameOf(lookups.gastronomie, draft.gastronomie);
  const begruendung = trimmed(draft.gastronomie_begruendung);
  const nnName = trimmed(draft.nachnutzungName);
  const nnArt = d.vermietet
    ? nameOf(lookups.nachnutzungsart, draft.nachnutzungsart)
    : nameOf(lookups.zwischennutzungsart, draft.zwischennutzungsart);
  const foerderprojekt = trimmed(draft.foerderprojekt);

  const rows: (ReviewRow | false)[] = [
    {
      k: "Adresse",
      v: adresseSearching ? "wird gesucht …" : trimmed(adresse) ?? "–",
    },
    {
      k: "Stadtbezirk",
      v: infoLoading ? "wird ermittelt …" : info?.stadtbezirk ?? "–",
    },
    { k: "ALKIS-Gebäude", v: buildingText(building) },
    { k: "Zusatz", v: trimmed(draft.zus_adressangabe) ?? "–" },
    {
      k: "Fotos",
      v: PHOTO_GROUPS.map(
        (g) => `${draft.photos[g.name].length} ${g.short.toLowerCase()}`
      ).join(" · "),
      step: "fotos",
      missing: need(
        ...PHOTO_GROUPS.map((g): [boolean, string] => [
          draft.photos[g.name].length < g.min,
          `Foto ${g.label} fehlt`,
        ])
      ),
    },
    {
      k: "Fläche",
      v: !d.flaecheKlasse
        ? FEHLT
        : d.flaeche !== undefined
        ? `${d.flaeche.toLocaleString("de-DE")} m² (${d.flaecheKlasse.name})`
        : d.flaecheKlasse.name,
      step: "objekt",
      missing: need([!d.flaecheKlasse, "Größe der Fläche fehlt"]),
    },
    {
      k: "Nettokaltmiete",
      v: d.kaltmieteInvalid
        ? "ungültig"
        : d.kaltmiete !== undefined
        ? formatEuro(d.kaltmiete) +
          (d.proQmText !== undefined ? ` (${d.proQmText} pro m²)` : "")
        : "–",
      step: "objekt",
      missing: need([
        d.kaltmieteInvalid,
        "Nettokaltmiete ist keine gültige Zahl",
      ]),
    },
    {
      k: "Geschosse",
      v:
        draft.geschosse === undefined
          ? FEHLT
          : String(draft.geschosse) +
            (d.multiStorey
              ? " · " +
                AUFZUG_FIELDS.map(
                  ([key, label]) =>
                    `${label} ${nameOf(lookups.vorhanden, draft[key]) ?? "?"}`
                ).join(", ")
              : ""),
      step: "objekt",
      missing: need(
        [draft.geschosse === undefined, "Anzahl Geschosse fehlt"],
        [
          d.multiStorey &&
            AUFZUG_FIELDS.some(([key]) => draft[key] === undefined),
          "Angaben zu Rolltreppe und Aufzügen fehlen",
        ]
      ),
    },
    {
      k: "Nutzungsart",
      v: nameOf(lookups.nutzungsart, draft.vorherige_nutzungsart) ?? FEHLT,
      step: "objekt",
      missing: need([
        draft.vorherige_nutzungsart === undefined,
        "Vorherige Nutzungsart fehlt",
      ]),
    },
    { k: "Vorherige Nutzung", v: trimmed(draft.vorherige_nutzung) ?? "–" },
    {
      k: "Gastronomie",
      v:
        draft.gastronomie === undefined
          ? FEHLT
          : d.gastronomieJa
          ? `${gastronomie}: ${begruendung ?? "Begründung fehlt"}`
          : gastronomie ?? "–",
      step: "verfuegbar",
      missing: need(
        [draft.gastronomie === undefined, "Gastronomie-Einschätzung fehlt"],
        [d.gastronomieJa && !begruendung, "Begründung Gastronomie fehlt"]
      ),
    },
    {
      k: "Leerstand seit",
      v: datumText(draft.leerstandSeitModus, draft.leerstandSeitMonat),
      step: "verfuegbar",
      missing: need([
        draft.leerstandSeitModus === "monat" && !draft.leerstandSeitMonat,
        "Monat des Leerstandsbeginns fehlt",
      ]),
    },
    {
      k: "Verfügbar",
      v: datumText(draft.verfuegbarModus, draft.verfuegbarMonat),
      step: "verfuegbar",
      missing: need([
        draft.verfuegbarModus === "monat" && !draft.verfuegbarMonat,
        "Monat der Verfügbarkeit fehlt",
      ]),
    },
    {
      k: "Quelle",
      v: draft.quelle ?? FEHLT,
      step: "verfuegbar",
      missing: need([!draft.quelle, "Quelle fehlt"]),
    },
    d.linkBad
      ? {
          k: "Link",
          v: "ungültig",
          step: "verfuegbar",
          missing: ["Link ist nicht gültig"],
        }
      : !!d.link && {
          k: "Link",
          v: (
            <a href={d.link} target="_blank" rel="noreferrer">
              {linkText(d.link)}
            </a>
          ),
        },
    !!trimmed(draft.ausstattung) && {
      k: "Ausstattung",
      v: draft.ausstattung.trim(),
    },
    !!trimmed(draft.sonstige_hinweise) && {
      k: "Sonstige Hinweise",
      v: draft.sonstige_hinweise.trim(),
    },
    editing && {
      k: "Nachnutzung",
      v: labelOf(ANLASS_OPTIONS, draft.nachnutzungAnlass) ?? "–",
    },
    ...(d.umgewidmet
      ? [
          {
            k: d.vermietet ? "Neue Nutzung" : "Zwischennutzende*r",
            v: nnName ?? FEHLT,
            step: "nachnutzung" as const,
            missing: need([
              !nnName,
              d.vermietet ? "Neue Nutzung fehlt" : "Zwischennutzende*r fehlt",
            ]),
          },
          {
            k: d.vermietet ? "Neue Nutzungsart" : "Zwischennutzungsart",
            v: nnArt ?? FEHLT,
            step: "nachnutzung" as const,
            missing: need([
              !nnArt,
              d.vermietet ? "Nutzungsart fehlt" : "Zwischennutzungsart fehlt",
            ]),
          },
          {
            k: "Mietvertrag bis",
            v: mietvertragText(draft.mietvertragModus, draft.mietvertragMonat),
            step: "nachnutzung" as const,
            missing: need(
              [!draft.mietvertragModus, "Mietvertrag bis fehlt"],
              [
                draft.mietvertragModus === "monat" && !draft.mietvertragMonat,
                "Monat des Mietvertragsendes fehlt",
              ]
            ),
          },
          {
            k: "Förderung",
            v:
              draft.foerderung === undefined
                ? FEHLT
                : d.gefoerdert
                ? `Gefördert: ${foerderprojekt ?? "Förderprojekt fehlt"}`
                : nameOf(lookups.foerderung, draft.foerderung) ?? "–",
            step: "nachnutzung" as const,
            missing: need(
              [draft.foerderung === undefined, "Förderung fehlt"],
              [d.gefoerdert && !foerderprojekt, "Förderprojekt fehlt"]
            ),
          },
          !!trimmed(draft.nachnutzungHinweise) && {
            k: "Hinweise zur Nachnutzung",
            v: draft.nachnutzungHinweise.trim(),
          },
        ]
      : []),
  ];
  return rows.filter((row): row is ReviewRow => !!row);
};

export const missingOf = (
  rows: ReviewRow[],
  steps: WizardStep[]
): MissingEntry[] =>
  rows.flatMap((row) =>
    (row.missing ?? []).map((label) => ({
      label,
      step: steps.findIndex((s) => s.key === row.step),
    }))
  );
