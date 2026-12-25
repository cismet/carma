import { describe, expect, it } from "vitest";

import {
  TILES_CACHE_CEILING_BYTES,
  resolveTilesCacheBounds,
  resolveTilesCacheCeiling,
  resolveTilesCacheMaximum,
  normalizeTilesCachePriority,
  resolveTilesPoolGuarantee,
  resolveTilesPoolShare,
} from "./tile-cache-policy";
import { TILES_LOAD_POLICY } from "./tile-load-config";

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

const desktop = {
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140",
  platform: "MacIntel",
  maxTouchPoints: 0,
};

describe("resolveTilesCacheCeiling", () => {
  it("caps iOS and iPadOS devices, including touch Macs", () => {
    expect(
      resolveTilesCacheCeiling({
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
        platform: "iPhone",
        maxTouchPoints: 5,
      })
    ).toBe(TILES_CACHE_CEILING_BYTES.ios);
    expect(
      resolveTilesCacheCeiling({
        ...desktop,
        maxTouchPoints: 5,
        deviceMemoryGiB: 8,
      })
    ).toBe(TILES_CACHE_CEILING_BYTES.ios);
  });

  it("caps Android and other mobile devices", () => {
    expect(
      resolveTilesCacheCeiling({
        userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari",
        platform: "Linux armv8l",
        maxTouchPoints: 5,
        deviceMemoryGiB: 8,
      })
    ).toBe(TILES_CACHE_CEILING_BYTES.mobile);
  });

  it("scales Chromium desktops by device memory within bounds", () => {
    expect(resolveTilesCacheCeiling({ ...desktop, deviceMemoryGiB: 0.5 })).toBe(
      TILES_CACHE_CEILING_BYTES.desktopMinimum
    );
    expect(resolveTilesCacheCeiling({ ...desktop, deviceMemoryGiB: 4 })).toBe(
      4 * TILES_CACHE_CEILING_BYTES.perDeviceMemoryGiB
    );
    expect(resolveTilesCacheCeiling({ ...desktop, deviceMemoryGiB: 7 })).toBe(
      TILES_CACHE_CEILING_BYTES.windowBudget
    );
    expect(resolveTilesCacheCeiling({ ...desktop, deviceMemoryGiB: 64 })).toBe(
      TILES_CACHE_CEILING_BYTES.windowBudget
    );
    expect(resolveTilesCacheCeiling(desktop)).toBe(
      TILES_CACHE_CEILING_BYTES.windowBudget
    );
  });

  it("accepts explicit budgets up to the window budget, retaining the floor and safe defaults", () => {
    expect(
      resolveTilesCacheCeiling(desktop, {
        cacheBudgetBytes: 256 * MIB,
        cacheOverflowBytes: 256 * MIB,
      })
    ).toBe(512 * MIB);
    expect(
      resolveTilesCacheCeiling(desktop, {
        cacheBudgetBytes: 4 * GIB,
        cacheOverflowBytes: 4 * GIB,
      })
    ).toBe(TILES_CACHE_CEILING_BYTES.windowBudget);
    expect(
      resolveTilesCacheCeiling(desktop, {
        cacheBudgetBytes: 16 * MIB,
      })
    ).toBe(TILES_CACHE_CEILING_BYTES.floor);
    expect(
      resolveTilesCacheCeiling(desktop, {
        cacheBudgetBytes: 256 * MIB,
        cacheOverflowBytes: Number.POSITIVE_INFINITY,
      })
    ).toBe(TILES_CACHE_CEILING_BYTES.windowBudget);
    expect(
      resolveTilesCacheCeiling(desktop, { cacheBudgetBytes: 128 * GIB })
    ).toBe(TILES_CACHE_CEILING_BYTES.windowBudget);
  });

  it("derives eviction bounds around the physical ceiling", () => {
    const bounds = resolveTilesCacheBounds({
      ceilingBytes: 1 * GIB,
      estimateBytes: 4 * MIB,
    });
    expect(bounds.minBytesSize).toBe(
      Math.floor(GIB * TILES_LOAD_POLICY.cacheRetentionFraction)
    );
    expect(bounds.maxBytesSize).toBe(
      GIB + TILES_LOAD_POLICY.cacheDriftSlackMinBytes
    );
    expect(
      resolveTilesCacheBounds({ ceilingBytes: GIB, estimateBytes: 16 * MIB })
        .maxBytesSize
    ).toBe(GIB + 8 * 16 * MIB);
  });
});

describe("window budget", () => {
  it("gives a tileset what the others of its window do not hold", () => {
    const budgetBytes = 3 * GIB;
    expect(resolveTilesPoolShare({ budgetBytes, othersCachedBytes: 0 })).toBe(
      budgetBytes
    );
    expect(
      resolveTilesPoolShare({ budgetBytes, othersCachedBytes: 2 * GIB })
    ).toBe(GIB);
    // A late tileset next to a full one still gets the floor.
    expect(
      resolveTilesPoolShare({ budgetBytes, othersCachedBytes: 4 * GIB })
    ).toBe(TILES_CACHE_CEILING_BYTES.floor);
  });

  it("never gives a tileset less than its guaranteed part", () => {
    const budgetBytes = 3 * GIB;
    // The other tileset filled 2.5 GiB first; this one is guaranteed 1 GiB.
    expect(
      resolveTilesPoolShare({
        budgetBytes,
        othersCachedBytes: 2.5 * GIB,
        guaranteedBytes: GIB,
      })
    ).toBe(GIB);
    // More room than the guarantee is still used.
    expect(
      resolveTilesPoolShare({
        budgetBytes,
        othersCachedBytes: 0.5 * GIB,
        guaranteedBytes: GIB,
      })
    ).toBe(2.5 * GIB);
    // A guarantee never exceeds the budget.
    expect(
      resolveTilesPoolShare({
        budgetBytes,
        othersCachedBytes: 0,
        guaranteedBytes: 5 * GIB,
      })
    ).toBe(budgetBytes);
  });

  it("weights guarantees by cache priority", () => {
    const budgetBytes = 3 * GIB;
    expect(
      resolveTilesPoolGuarantee({ budgetBytes, priority: 1, totalPriority: 1.5 })
    ).toBe(2 * GIB);
    expect(
      resolveTilesPoolGuarantee({
        budgetBytes,
        priority: 0.5,
        totalPriority: 1.5,
      })
    ).toBe(GIB);
    expect(normalizeTilesCachePriority(undefined)).toBe(1);
    expect(normalizeTilesCachePriority(0)).toBe(1);
    expect(normalizeTilesCachePriority(-2)).toBe(1);
    expect(normalizeTilesCachePriority(Number.NaN)).toBe(1);
    expect(normalizeTilesCachePriority(0.5)).toBe(0.5);
  });

  it("respects explicit, learned, mobile and reported low-memory hard limits", () => {
    expect(resolveTilesCacheMaximum(desktop)).toBe(
      TILES_CACHE_CEILING_BYTES.windowBudget
    );
    expect(
      resolveTilesCacheMaximum(desktop, { cacheBudgetBytes: GIB })
    ).toBe(GIB);
    expect(
      resolveTilesCacheMaximum(desktop, { cacheBudgetBytes: 7 * GIB })
    ).toBe(TILES_CACHE_CEILING_BYTES.windowBudget);
    expect(resolveTilesCacheMaximum(desktop, undefined, 2 * GIB)).toBe(
      2 * GIB
    );
    expect(
      resolveTilesCacheMaximum(
        { ...desktop, deviceMemoryGiB: 2 },
        { cacheBudgetBytes: 24 * GIB }
      )
    ).toBe(1.5 * GIB);
    expect(
      resolveTilesCacheCeiling(
        { ...desktop, deviceMemoryGiB: 2 },
        { cacheBudgetBytes: 24 * GIB }
      )
    ).toBe(1.5 * GIB);
    expect(resolveTilesCacheMaximum({ ...desktop, maxTouchPoints: 5 })).toBe(
      TILES_CACHE_CEILING_BYTES.ios
    );
    expect(
      resolveTilesCacheMaximum({ ...desktop, userAgent: "Android Mobile" })
    ).toBe(TILES_CACHE_CEILING_BYTES.mobile);
  });
});
