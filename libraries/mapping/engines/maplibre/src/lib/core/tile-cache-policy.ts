import { TILES_LOAD_POLICY } from "./tile-load-config";

const MIB = 1024 ** 2;
const GIB = 1024 ** 3;

export const TILE_MEMORY_ALLOCATION_ERROR =
  /out of memory|allocation failed|failed to allocate|cannot allocate memory/i;

/**
 * Decision: TILES_COVERAGE.md#resident-cache-ceiling-policy.
 * One fixed budget per window for all 3D tilesets together (see
 * `resolveTilesPoolShare`). Desktops get 3 GiB, scaled down only when the
 * browser reports little memory; phones and tablets keep their hard caps. No
 * consumer budget raises these; confirmed memory failures lower them for the
 * current bundle.
 */
export const TILES_CACHE_CEILING_BYTES = {
  windowBudget: 3 * GIB,
  ios: 384 * MIB,
  mobile: 512 * MIB,
  desktopMinimum: 768 * MIB,
  perDeviceMemoryGiB: 768 * MIB,
  floor: 128 * MIB,
} as const;

export type TilesDeviceProfile = Readonly<{
  deviceMemoryGiB?: number;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
}>;

export type TilesCacheStyleLimits = Readonly<{
  cacheBudgetBytes?: number;
  cacheOverflowBytes?: number;
}>;

const isIosDevice = (device: TilesDeviceProfile): boolean =>
  /iPhone|iPad|iPod/i.test(device.userAgent) ||
  (device.platform === "MacIntel" && device.maxTouchPoints > 1);

const isMobileDevice = (device: TilesDeviceProfile): boolean =>
  /Android|Mobile/i.test(device.userAgent);

const validDeviceMemory = (device: TilesDeviceProfile) =>
  device.deviceMemoryGiB !== undefined &&
  Number.isFinite(device.deviceMemoryGiB) &&
  device.deviceMemoryGiB > 0;

/** The window budget: the hard cap every tileset of a window shares. Browser
 * memory hints are not an allocation grant; they only lower it.
 */
export const resolveTilesCacheMaximum = (
  device: TilesDeviceProfile,
  style?: TilesCacheStyleLimits,
  learnedCeilingBytes?: number | null
): number => {
  let maximum: number = isIosDevice(device)
    ? TILES_CACHE_CEILING_BYTES.ios
    : isMobileDevice(device)
    ? TILES_CACHE_CEILING_BYTES.mobile
    : validDeviceMemory(device)
    ? Math.min(
        TILES_CACHE_CEILING_BYTES.windowBudget,
        Math.max(
          TILES_CACHE_CEILING_BYTES.desktopMinimum,
          device.deviceMemoryGiB! * TILES_CACHE_CEILING_BYTES.perDeviceMemoryGiB
        )
      )
    : TILES_CACHE_CEILING_BYTES.windowBudget;
  if (
    Number.isFinite(style?.cacheBudgetBytes) &&
    Number.isFinite(style?.cacheOverflowBytes ?? 0)
  )
    maximum = Math.min(
      maximum,
      Math.max(0, style!.cacheBudgetBytes!) +
        Math.max(0, style?.cacheOverflowBytes ?? 0)
    );
  if (learnedCeilingBytes != null && Number.isFinite(learnedCeilingBytes))
    maximum = Math.min(maximum, learnedCeilingBytes);
  return Math.max(TILES_CACHE_CEILING_BYTES.floor, Math.floor(maximum));
};

/**
 * One tileset's share of the window budget: what the other tilesets of the
 * window do not hold, and never less than its guaranteed part. Each LRU keeps
 * unused retention only up to a fraction of its own share, so a tileset that
 * needs room finds it and the others shrink as it grows. The guarantee keeps
 * a tileset that arrived second from being starved by one that filled the
 * window first; the others then shrink to make room for it. The floor keeps a
 * late tileset drawable next to a full one.
 */
export const resolveTilesPoolShare = (
  input: Readonly<{
    budgetBytes: number;
    othersCachedBytes: number;
    /** Bytes this tileset may claim whatever the others hold. */
    guaranteedBytes?: number;
  }>
): number =>
  Math.max(
    TILES_CACHE_CEILING_BYTES.floor,
    Math.floor(input.budgetBytes - Math.max(0, input.othersCachedBytes)),
    Math.floor(Math.min(input.budgetBytes, input.guaranteedBytes ?? 0))
  );

/**
 * A tileset's guaranteed part of the window budget, weighted by the
 * `cachePriority` of every tileset in the window (1 when not declared). Two
 * tilesets of priority 1 and 0.5 are guaranteed two thirds and one third.
 */
export const resolveTilesPoolGuarantee = (
  input: Readonly<{
    budgetBytes: number;
    priority: number;
    /** Sum over all tilesets of the window, this one included. */
    totalPriority: number;
  }>
): number =>
  input.totalPriority > 0 && input.priority > 0
    ? Math.floor((input.budgetBytes * input.priority) / input.totalPriority)
    : 0;

/** A declared `cachePriority`, or 1; zero, negative and non-finite count as 1. */
export const normalizeTilesCachePriority = (priority?: number): number =>
  priority !== undefined && Number.isFinite(priority) && priority > 0
    ? priority
    : 1;

export const resolveTilesCacheCeiling = (
  device: TilesDeviceProfile,
  style?: TilesCacheStyleLimits,
  /** A ceiling learned from an earlier failure; only ever lowers the result. */
  learnedCeilingBytes?: number | null
): number => {
  const hardCap = resolveTilesCacheMaximum(device);
  let ceiling: number = hardCap;
  const budget = style?.cacheBudgetBytes;
  if (budget !== undefined && Number.isFinite(budget)) {
    const overflow = style?.cacheOverflowBytes ?? 0;
    const styleCeiling = Number.isFinite(overflow)
      ? Math.max(0, budget) + Math.max(0, overflow)
      : Number.POSITIVE_INFINITY;
    if (Number.isFinite(styleCeiling))
      ceiling = Math.min(styleCeiling, hardCap);
  }
  if (
    learnedCeilingBytes !== undefined &&
    learnedCeilingBytes !== null &&
    Number.isFinite(learnedCeilingBytes)
  )
    ceiling = Math.min(ceiling, learnedCeilingBytes);
  return Math.max(TILES_CACHE_CEILING_BYTES.floor, Math.floor(ceiling));
};

export type TilesCacheBounds = Readonly<{
  minBytesSize: number;
  maxBytesSize: number;
}>;

/** Eviction bounds of the LRU around a physical admission ceiling. */
export const resolveTilesCacheBounds = (input: {
  ceilingBytes: number;
  estimateBytes: number;
}): TilesCacheBounds => ({
  minBytesSize: Math.floor(
    input.ceilingBytes * TILES_LOAD_POLICY.cacheRetentionFraction
  ),
  maxBytesSize:
    input.ceilingBytes +
    Math.max(
      TILES_LOAD_POLICY.cacheDriftSlackMinBytes,
      TILES_LOAD_POLICY.cacheDriftSlackEstimates * input.estimateBytes
    ),
});
