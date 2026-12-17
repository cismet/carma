import type { LeerstandFeatureCollection } from "../types/leerstand";
import type { Lookups } from "../types/lookups";
import { GASTRONOMIE_KEY } from "./lookups";
import type { LeerstandStatus } from "./status";
import { leerstandStatus, STATUS_ORDER, STATUS_STYLE } from "./status";

export interface LeerstandFilter {
  status: LeerstandStatus[];
  excludedFlaechen: number[];
  nurGastronomie: boolean;
}

export const DEFAULT_FILTER: LeerstandFilter = {
  status: STATUS_ORDER,
  excludedFlaechen: [],
  nurGastronomie: false,
};

export const describeFilter = (
  filter: LeerstandFilter,
  lookups?: Lookups
): string | null => {
  const parts: string[] = [];
  if (filter.status.length < STATUS_ORDER.length) {
    parts.push(
      filter.status.length === 0
        ? "kein Status"
        : STATUS_ORDER.filter((s) => filter.status.includes(s))
            .map((s) => STATUS_STYLE[s].label)
            .join(", ")
    );
  }
  if (filter.excludedFlaechen.length > 0 && lookups) {
    const shown = lookups.flaeche.filter(
      (f) => !filter.excludedFlaechen.includes(f.id)
    );
    parts.push(
      shown.length === 0
        ? "keine Flächengröße"
        : shown.map((f) => f.name).join(", ")
    );
  }
  if (filter.nurGastronomie) {
    parts.push("für Gastronomie geeignet");
  }
  return parts.length > 0 ? parts.join(" | ") : null;
};

export const applyFilter = (
  fc: LeerstandFeatureCollection,
  filter: LeerstandFilter,
  lookups?: Lookups
): LeerstandFeatureCollection => {
  const gastronomieJaId = lookups?.gastronomie.find(
    (g) => g.key === GASTRONOMIE_KEY.JA
  )?.id;
  return {
    ...fc,
    features: fc.features.filter(({ properties: p }) => {
      if (!filter.status.includes(leerstandStatus(p.nachnutzung_anlass_key))) {
        return false;
      }
      if (p.flaeche && filter.excludedFlaechen.includes(p.flaeche.id)) {
        return false;
      }
      if (filter.nurGastronomie && p.gastronomie_id !== gastronomieJaId) {
        return false;
      }
      return true;
    }),
  };
};
