// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import type { Map as MaplibreMap } from "maplibre-gl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAP_LOADING_PHASE as PHASE } from "../../core/map-loading-progress";
import { publishMapLoadingProgress } from "../integrations/map-loading-progress";
import { useMapLoadingPhasesPending } from "./use-map-loading-phases-pending";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useMapLoadingPhasesPending", () => {
  it("follows open work of the asked phases only", () => {
    vi.useFakeTimers();
    const map = { on: vi.fn(), off: vi.fn() } as unknown as MaplibreMap;
    const { result } = renderHook(() =>
      useMapLoadingPhasesPending(map, [PHASE.SHADOW, PHASE.TERRAIN])
    );
    expect(result.current).toBe(false);

    act(() => {
      publishMapLoadingProgress(map, PHASE.CONTENT, "map", 0.5);
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe(false);

    act(() => {
      publishMapLoadingProgress(map, PHASE.SHADOW, "mesh:casters", 0.2);
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe(true);

    // the shadow is complete while the map content still loads
    act(() => {
      publishMapLoadingProgress(map, PHASE.SHADOW, "mesh:casters", 1);
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe(false);

    // content tracking belongs to the map-wide bar, not to this reader
    expect(map.on).not.toHaveBeenCalled();
  });

  it("is false without a map", () => {
    const { result } = renderHook(() =>
      useMapLoadingPhasesPending(null, [PHASE.SHADOW])
    );
    expect(result.current).toBe(false);
  });
});
