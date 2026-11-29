import type { Map as MaplibreMap } from "maplibre-gl";

import { MAP_LOADING_PHASE } from "../../core/map-loading-progress";
import { publishMapLoadingProgress } from "./map-loading-progress";

type CasterPlanProgress = {
  converged: boolean;
  requests: ReadonlySet<unknown>;
  support: ReadonlySet<unknown>;
  unpreparedParents: ReadonlySet<unknown>;
};

/** Share of the offscreen caster plan that is loaded. Done once every caster
 * is final, or once nothing is left that will load: a blocked plan must not
 * report open work forever. */
export const casterPlanLoadingFraction = (plan: CasterPlanProgress) => {
  if (plan.converged || (!plan.requests.size && !plan.unpreparedParents.size))
    return 1;
  const loaded = Math.max(0, plan.support.size - plan.requests.size);
  return Math.min(0.99, loaded / Math.max(1, plan.support.size));
};

/** Offscreen casters load out of sight, so the visitor cannot tell that the
 * shadow is still incomplete. They report as shadow work of their tileset. */
export const publishShadowCasterLoading = (
  runtimeState: { map: MaplibreMap | null; layerId: string },
  fraction: number,
  recordDuration = true
) => {
  if (!runtimeState.map) return;
  publishMapLoadingProgress(
    runtimeState.map,
    MAP_LOADING_PHASE.SHADOW,
    `${runtimeState.layerId}:casters`,
    fraction,
    recordDuration
  );
};
