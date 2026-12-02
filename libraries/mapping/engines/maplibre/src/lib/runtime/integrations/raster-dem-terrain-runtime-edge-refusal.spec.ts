import { afterEach, describe, expect, it, vi } from "vitest";
import { TerrainMemoryDeferredError } from "../../core/terrain-memory-admission";
import {
  createIdlePrefetchFixture,
  installRasterDemTerrainRuntimeFixture,
} from "./raster-dem-terrain-runtime.test-support";

// Refuses the edges of every cut with more than one piece while it counts down.
const edgeRefusal = vi.hoisted(() => ({ remaining: 0, calls: 0 }));

vi.mock("./raster-dem-terrain-equal-level-seams", async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import("./raster-dem-terrain-equal-level-seams")
    >();
  return {
    ...original,
    prepareEqualLevelTerrainBoundaries: async (
      ...args: Parameters<typeof original.prepareEqualLevelTerrainBoundaries>
    ) => {
      if (args[1].size > 1) {
        edgeRefusal.calls += 1;
        if (edgeRefusal.remaining > 0) {
          edgeRefusal.remaining -= 1;
          throw new TerrainMemoryDeferredError(1);
        }
      }
      return original.prepareEqualLevelTerrainBoundaries(...args);
    },
  };
});

describe("terrain edge refusal at publication", () => {
  installRasterDemTerrainRuntimeFixture();
  afterEach(() => {
    edgeRefusal.remaining = 0;
    edgeRefusal.calls = 0;
  });

  const refine = async (f: ReturnType<typeof createIdlePrefetchFixture>) => {
    await f.start();
    await f.runtime.ready;
    await vi.waitFor(() => expect(f.runtime.isBaseViewReady?.()).toBe(true));
    expect(f.runtime.getPublishedTerrainTiles()).toHaveLength(1);
    f.runtime.setErrorTarget(0.00001);
  };

  it("plans again with fewer pieces when the edges of a cut do not fit", async () => {
    const f = createIdlePrefetchFixture("edge-refusal-replan", 11, {
      maxSelectionTiles: 16,
      requestConcurrency: 1,
    });
    const frames = setInterval(() => f.runtime.update(f.frame), 1);
    try {
      await refine(f);
      edgeRefusal.remaining = 1;
      await vi.waitFor(
        () =>
          expect(
            f.runtime.getPublishedTerrainTiles().length
          ).toBeGreaterThan(1),
        { timeout: 2000 }
      );
      expect(edgeRefusal.calls).toBe(2);
      expect(f.runtime.getTerrainCacheStats()).toMatchObject({
        selectionTileBudget: 12,
        memoryDeferred: false,
      });
      expect(f.onError).not.toHaveBeenCalled();
    } finally {
      clearInterval(frames);
      f.runtime.dispose();
    }
  });

  it("keeps the coarse cut once the smallest plan still does not fit", async () => {
    const f = createIdlePrefetchFixture("edge-refusal-floor", 11, {
      maxSelectionTiles: 16,
      requestConcurrency: 1,
    });
    const frames = setInterval(() => f.runtime.update(f.frame), 1);
    try {
      await refine(f);
      edgeRefusal.remaining = Infinity;
      // 16, 12, 9, then the floor of 8 pieces refuses for good.
      await vi.waitFor(
        () =>
          expect(f.runtime.getTerrainCacheStats().memoryDeferred).toBe(true),
        { timeout: 2000 }
      );
      expect(f.runtime.getTerrainCacheStats().selectionTileBudget).toBe(8);
      expect(edgeRefusal.calls).toBe(4);
      const calls = edgeRefusal.calls;
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(edgeRefusal.calls).toBe(calls);
      expect(f.runtime.getPublishedTerrainTiles()).toHaveLength(1);
      expect(f.onError).not.toHaveBeenCalled();
    } finally {
      clearInterval(frames);
      f.runtime.dispose();
    }
  });
});
