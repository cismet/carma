import { act, cleanup, renderHook } from "@testing-library/react";
import type { Map as MaplibreMap } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SHADOW_COMPLETION_SHOW_DELAY_MS,
  useShadowCompletionPending,
} from "./useShadowCompletionPending";

const engine = vi.hoisted(() => ({
  pending: false,
  phases: [] as unknown[],
}));
vi.mock("@carma-mapping/engines/maplibre", () => ({
  MAP_LOADING_PHASE: {
    CONTENT: "content",
    TERRAIN: "terrain",
    SHADOW: "shadow",
  },
  useMapLoadingPhasesPending: (_map: unknown, phases: unknown[]) => {
    engine.phases = phases;
    return engine.pending;
  },
}));

const createMap = () => {
  const handlers = new Map<string, Set<() => void>>();
  let moving = false;
  const map = {
    isMoving: () => moving,
    on: (type: string, handler: () => void) => {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type)?.add(handler);
    },
    off: (type: string, handler: () => void) =>
      handlers.get(type)?.delete(handler),
  } as unknown as MaplibreMap;
  const fire = (type: "movestart" | "moveend") => {
    moving = type === "movestart";
    for (const handler of handlers.get(type) ?? []) handler();
  };
  return { map, fire, handlers };
};

beforeEach(() => {
  vi.useFakeTimers();
  engine.pending = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useShadowCompletionPending", () => {
  it("watches the shadow and terrain phases, shows after the delay and drops at once", () => {
    const { map } = createMap();
    engine.pending = true;
    const { result, rerender } = renderHook(() =>
      useShadowCompletionPending(map, true)
    );
    expect(engine.phases).toEqual(["shadow", "terrain"]);
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(SHADOW_COMPLETION_SHOW_DELAY_MS - 1);
    });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);

    engine.pending = false;
    rerender();
    expect(result.current).toBe(false);
  });

  it("stays silent for short completions", () => {
    const { map } = createMap();
    engine.pending = true;
    const { result, rerender } = renderHook(() =>
      useShadowCompletionPending(map, true)
    );
    act(() => {
      vi.advanceTimersByTime(SHADOW_COMPLETION_SHOW_DELAY_MS / 2);
    });
    engine.pending = false;
    rerender();
    act(() => {
      vi.advanceTimersByTime(SHADOW_COMPLETION_SHOW_DELAY_MS);
    });
    expect(result.current).toBe(false);
  });

  it("is hidden while the map moves and restarts the delay afterwards", () => {
    const { map, fire, handlers } = createMap();
    engine.pending = true;
    const { result, unmount } = renderHook(() =>
      useShadowCompletionPending(map, true)
    );
    act(() => {
      vi.advanceTimersByTime(SHADOW_COMPLETION_SHOW_DELAY_MS);
    });
    expect(result.current).toBe(true);

    act(() => fire("movestart"));
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(SHADOW_COMPLETION_SHOW_DELAY_MS);
    });
    expect(result.current).toBe(false);

    act(() => fire("moveend"));
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(SHADOW_COMPLETION_SHOW_DELAY_MS);
    });
    expect(result.current).toBe(true);

    unmount();
    expect(handlers.get("movestart")?.size).toBe(0);
    expect(handlers.get("moveend")?.size).toBe(0);
  });

  it("is hidden while the shadows are off or the sun is animated", () => {
    const { map } = createMap();
    engine.pending = true;
    const { result } = renderHook(() => useShadowCompletionPending(map, false));
    act(() => {
      vi.advanceTimersByTime(SHADOW_COMPLETION_SHOW_DELAY_MS * 2);
    });
    expect(result.current).toBe(false);
  });
});
