import type { Map as MaplibreMap } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { MAP_LOADING_PHASE as PHASE } from "../../core/map-loading-progress";
import { getMapLoadingProgress } from "./map-loading-progress";
import {
  casterPlanLoadingFraction,
  publishShadowCasterLoading,
} from "./three-tiles-runtime-caster-loading";

const plan = ({
  converged = false,
  requests = 0,
  support = 0,
  unpreparedParents = 0,
}) => ({
  converged,
  requests: new Set(Array.from({ length: requests }, (_, i) => `r${i}`)),
  support: new Set(Array.from({ length: support }, (_, i) => `s${i}`)),
  unpreparedParents: new Set(
    Array.from({ length: unpreparedParents }, (_, i) => `p${i}`)
  ),
});

describe("offscreen caster loading", () => {
  it("is done once every caster is final", () => {
    expect(casterPlanLoadingFraction(plan({ converged: true, support: 4 }))).toBe(
      1
    );
  });
  it("is done when nothing is left that will load, so a blocked plan never spins", () => {
    expect(casterPlanLoadingFraction(plan({ support: 3 }))).toBe(1);
  });
  it("reports the loaded share while casters still load", () => {
    expect(casterPlanLoadingFraction(plan({ support: 4, requests: 2 }))).toBe(
      0.5
    );
  });
  it("stays open while tile metadata is still missing", () => {
    expect(casterPlanLoadingFraction(plan({ unpreparedParents: 1 }))).toBe(0);
  });
  it("reports each tileset as its own shadow work and does nothing without a map", () => {
    const map = {} as MaplibreMap;
    publishShadowCasterLoading({ map, layerId: "mesh" }, 0.5);
    expect(getMapLoadingProgress(map).pendingPhases).toEqual([PHASE.SHADOW]);
    publishShadowCasterLoading({ map, layerId: "lod2" }, 1);
    publishShadowCasterLoading({ map, layerId: "mesh" }, 1, false);
    expect(getMapLoadingProgress(map).active).toBe(false);
    expect(() =>
      publishShadowCasterLoading({ map: null, layerId: "mesh" }, 0)
    ).not.toThrow();
  });
});
