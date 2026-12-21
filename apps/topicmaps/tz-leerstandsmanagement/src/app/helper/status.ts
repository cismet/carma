import type { ExpressionSpecification } from "maplibre-gl";
import { NACHNUTZUNG_ANLASS_KEY } from "./lookups";

export type LeerstandStatus = "leer" | "vermietet" | "zwischennutzung";

interface StatusStyle {
  label: string;
  fill: string;
  stroke: string;
}

export const STATUS_STYLE: Record<LeerstandStatus, StatusStyle> = {
  leer: { label: "Leerstand", fill: "#c62828", stroke: "#7f0000" },
  vermietet: { label: "Vermietet", fill: "#2e7d32", stroke: "#1b5e20" },
  zwischennutzung: {
    label: "Zwischennutzung",
    fill: "#f9a825",
    stroke: "#a86d00",
  },
};

export const DRAFT_STYLE: StatusStyle = {
  label: "Entwurf (nicht gespeichert)",
  fill: "#3b8eae",
  stroke: "#235568",
};

export const STATUS_ORDER: LeerstandStatus[] = [
  "leer",
  "zwischennutzung",
  "vermietet",
];

export const leerstandStatus = (
  anlassKey: number | null | undefined
): LeerstandStatus =>
  anlassKey === NACHNUTZUNG_ANLASS_KEY.VERMIETET
    ? "vermietet"
    : anlassKey === NACHNUTZUNG_ANLASS_KEY.ZWISCHENNUTZUNG
    ? "zwischennutzung"
    : "leer";

const anlassKeyExpr: ExpressionSpecification = [
  "coalesce",
  ["get", "nachnutzung_anlass_key"],
  -1,
];

export const byStatus = (
  pick: (s: StatusStyle) => string
): ExpressionSpecification => [
  "match",
  anlassKeyExpr,
  NACHNUTZUNG_ANLASS_KEY.VERMIETET,
  pick(STATUS_STYLE.vermietet),
  NACHNUTZUNG_ANLASS_KEY.ZWISCHENNUTZUNG,
  pick(STATUS_STYLE.zwischennutzung),
  pick(STATUS_STYLE.leer),
];

export const statusSortKey: ExpressionSpecification = [
  "match",
  anlassKeyExpr,
  NACHNUTZUNG_ANLASS_KEY.VERMIETET,
  0,
  NACHNUTZUNG_ANLASS_KEY.ZWISCHENNUTZUNG,
  1,
  2,
];
