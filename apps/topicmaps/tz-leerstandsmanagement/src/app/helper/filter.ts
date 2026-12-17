import type { LeerstandFeatureCollection } from "../types/leerstand";
import type { Lookups } from "../types/lookups";
import { GASTRONOMIE_KEY } from "./lookups";
import type { LeerstandStatus } from "./status";
import { leerstandStatus, STATUS_ORDER } from "./status";

export interface LeerstandFilter {
  status: LeerstandStatus[];
  /** ids of ls_flaeche classes that are hidden */
  excludedFlaechen: number[];
  nurGastronomie: boolean;
}

export const DEFAULT_FILTER: LeerstandFilter = {
  status: STATUS_ORDER,
  excludedFlaechen: [],
  nurGastronomie: false,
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
