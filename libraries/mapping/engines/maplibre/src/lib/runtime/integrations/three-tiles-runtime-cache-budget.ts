import { synchronizeSharedCacheCeiling } from "./three-tiles-shared-cache-ceiling";
import {
  CACHE_CEILING_FAILURE_FRACTION,
  CACHE_CEILING_REASON,
  EMPTY_CACHE_CEILING_MEMORY,
  endCacheCeilingSession as endCacheCeilingSessionMemory,
  learnCacheCeiling,
  readCacheCeilingMemory,
  recordCacheCeilingPeak,
  writeCacheCeilingMemory,
} from "./three-tiles-cache-ceiling-memory";
import {
  normalizeTilesCachePriority,
  resolveTilesCacheBounds,
  resolveTilesCacheMaximum,
  resolveTilesPoolShare,
} from "../../core/tile-cache-policy";
import {
  isTilesWindowTrimmed,
  joinTilesWindowPool,
  refreshTilesWindowPool,
  resolveTilesWindowShare,
  tilesWindowCachedBytes,
  tilesWindowOthersCachedBytes,
} from "./three-tiles-window-pool";
import { LOADED_LOADING_STATE } from "./three-tiles-runtime-vendor";
import { TILES_LOAD_POLICY } from "../../core/tile-load-config";
import type { ThreeTilesCacheState } from "./three-tiles-runtime-cache";
import {
  MESH_ALLOCATION_RECOVERY_PHASE,
  DEFAULT_CACHE_MAX_ITEMS,
  DEFAULT_CACHE_MIN_ITEMS,
} from "./three-tiles-runtime-config";
import type { ThreeTilesRuntimeServices } from "./three-tiles-runtime-context";
import type {
  CacheBudgetOptions,
  RuntimeLruCache,
  RuntimePriorityQueue,
  RuntimeTile,
} from "./three-tiles-runtime-types";

/** A larger window share reopens finer quality at most this often. */
const POOL_GROWTH_COOLDOWN_MS = 10_000;
/** Share changes below this only move the admission limit, not the bounds. */
const POOL_SHARE_HYSTERESIS_BYTES = 32 * 1024 ** 2;

/**
 * Applies cache limits from this tileset's share of the window budget and
 * learns a lower window budget after memory failures.
 */
export function createThreeTilesCacheBudget(
  runtimeState: ThreeTilesCacheState,
  dependencies: Pick<
    ThreeTilesRuntimeServices,
    | "getRuntimeCache"
    | "evictUnusedCacheItems"
    | "applyRequestConcurrency"
    | "requestRender"
    | "resetEffectiveErrorTarget"
    | "requestShadowSelectionRefresh"
    | "runDownloadQueues"
    | "scheduleSettledMeshAudit"
  >
) {
  // Context and allocation notifications can describe the same failed GPU work.
  // This episode stays local and ends only when the context is restored.
  let contextLossLearned = false;
  let lastSharedCeilingCheck = Number.NEGATIVE_INFINITY;
  let appliedTrim = false;
  /** The share the unused-tile retention was last sized from. */
  let appliedRetentionShare = Number.POSITIVE_INFINITY;

  /** The budget all tilesets of this window share. */
  const windowBudgetBytes = () =>
    resolveTilesCacheMaximum(
      runtimeState.deviceProfile,
      undefined,
      runtimeState.learnedCeilingBytes
    );
  /** This tileset's limit: its style's own and its share of the window. */
  const resolvePooledCeiling = () =>
    Math.min(
      resolveTilesCacheMaximum(
        runtimeState.deviceProfile,
        {
          cacheBudgetBytes: runtimeState.styleCacheBudgetBytes,
          cacheOverflowBytes: runtimeState.styleCacheOverflowBytes,
        },
        runtimeState.learnedCeilingBytes
      ),
      resolveTilesWindowShare(runtimeState, windowBudgetBytes())
    );

  /**
   * What the window leaves this tileset without its guarantee. Unused tiles
   * are retained only within this, so a guaranteed part protects what the
   * tileset loads for its view, never a reserve of tiles it no longer draws
   * while another tileset needs the room.
   */
  const resolveRetentionShare = () =>
    Math.min(
      runtimeState.ceilingBytes,
      resolveTilesPoolShare({
        budgetBytes: windowBudgetBytes(),
        othersCachedBytes: tilesWindowOthersCachedBytes(runtimeState),
      })
    );

  const refreshPoolShare = () => {
    if (!runtimeState.tiles || runtimeState.disposed) return;
    const previous = runtimeState.ceilingBytes;
    const next = resolvePooledCeiling();
    const trimmed = isTilesWindowTrimmed();
    const trimChanged = trimmed !== appliedTrim;
    // A ceiling held by the guarantee can stay put while the room the others
    // leave shrinks; the retention must follow that room all the same.
    // Before the first applied budget there is no retention to follow.
    const retentionShare = Math.min(next, resolveRetentionShare());
    if (
      Number.isFinite(appliedRetentionShare) &&
      Math.abs(retentionShare - appliedRetentionShare) >=
        POOL_SHARE_HYSTERESIS_BYTES &&
      next < previous + POOL_SHARE_HYSTERESIS_BYTES &&
      next > previous - POOL_SHARE_HYSTERESIS_BYTES
    ) {
      applyCacheBudget();
      return;
    }
    const recovery = runtimeState.allocationRecovery;
    // A tileset recovering from a memory failure keeps its lowered limit.
    const healthy =
      !runtimeState.memoryAdmissionPaused &&
      (!recovery ||
        recovery.phase === MESH_ALLOCATION_RECOVERY_PHASE.RECOVERED);
    if (
      !trimChanged &&
      ((next > previous && !healthy) ||
        (next < previous + POOL_SHARE_HYSTERESIS_BYTES &&
          next > previous - POOL_SHARE_HYSTERESIS_BYTES))
    )
      return;
    runtimeState.ceilingBytes = healthy ? next : Math.min(next, previous);
    applyCacheBudget();
    if (trimmed) {
      // Unfocused: keep what the window draws, nothing for a later view.
      dependencies.evictUnusedCacheItems();
      return;
    }
    const grew = runtimeState.ceilingBytes > previous;
    const now = performance.now();
    if (
      grew &&
      now - runtimeState.lastCacheGrowthAt >= POOL_GROWTH_COOLDOWN_MS
    ) {
      runtimeState.lastCacheGrowthAt = now;
      // New cache headroom justifies one finer quality attempt. Repeated
      // audits without a larger share cannot reopen the same request burst.
      runtimeState.memoryErrorTarget = Math.max(
        runtimeState.requestedErrorTarget,
        runtimeState.memoryErrorTarget / TILES_LOAD_POLICY.memoryTargetStep
      );
      runtimeState.memoryErrorTargetChangedAt = now;
    }
    runtimeState.meshDemandSweepPending = true;
    if (grew || trimChanged) {
      // More room, or focus is back: load what the view wants again.
      dependencies.requestShadowSelectionRefresh();
      runtimeState.tiles.dispatchEvent({ type: "needs-update" });
    } else dependencies.scheduleSettledMeshAudit();
    dependencies.requestRender();
  };

  const poolMember = {
    // The LRU directly: `getRuntimeCache` also publishes coverage.
    cachedBytes: () =>
      (runtimeState.tiles?.lruCache as RuntimeLruCache | undefined)
        ?.cachedBytes ?? 0,
    refresh: refreshPoolShare,
    priority: () =>
      normalizeTilesCachePriority(runtimeState.options.cachePriority),
  };

  /** Disposal leaves the pool (`three-tiles-runtime-attachment-disposal`). */
  const joinWindowPool: ThreeTilesRuntimeServices["joinWindowPool"] = () => {
    if (runtimeState.disposed) return;
    // The first budget starts from the share the window has left.
    if (joinTilesWindowPool(runtimeState, poolMember))
      runtimeState.ceilingBytes = Math.min(
        runtimeState.ceilingBytes,
        resolvePooledCeiling()
      );
  };

  const applyCacheBudget: ThreeTilesRuntimeServices["applyCacheBudget"] =
    () => {
      const cache = dependencies.getRuntimeCache();
      if (!cache) return;
      appliedTrim = isTilesWindowTrimmed();
      const ceiling = runtimeState.ceilingBytes;
      const bounds = resolveTilesCacheBounds({
        ceilingBytes: ceiling,
        estimateBytes: runtimeState.bytesPredictor.globalEstimate(),
      });
      // Admission stops at the physical ceiling (tiles register their predicted
      // bytes on admission, so `cachedBytes` grows before downloads finish); the
      // asynchronous eviction keeps a retention floor below it and only aborts
      // in-flight tiles once the real bytes drift far beyond the estimates.
      cache.minSize = DEFAULT_CACHE_MIN_ITEMS;
      cache.maxSize = DEFAULT_CACHE_MAX_ITEMS;
      appliedRetentionShare = resolveRetentionShare();
      const retentionBounds =
        appliedRetentionShare < ceiling
          ? resolveTilesCacheBounds({
              ceilingBytes: appliedRetentionShare,
              estimateBytes: runtimeState.bytesPredictor.globalEstimate(),
            })
          : bounds;
      // An unfocused window retains nothing beyond what it draws.
      cache.minBytesSize = appliedTrim
        ? 0
        : Math.min(bounds.minBytesSize, retentionBounds.minBytesSize);
      cache.maxBytesSize = bounds.maxBytesSize;
      cache.unloadPercent = TILES_LOAD_POLICY.cacheUnloadPercent;
      cache.isFull = () =>
        runtimeState.memoryAdmissionPaused ||
        cache.itemSet.size >= cache.maxSize ||
        cache.cachedBytes >= ceiling;
      cache.scheduleUnload();
    };

  const reapplyCacheBoundsIfDrifted: ThreeTilesRuntimeServices["reapplyCacheBoundsIfDrifted"] =
    () => {
      const cache = dependencies.getRuntimeCache();
      if (!cache) return;
      const bounds = resolveTilesCacheBounds({
        ceilingBytes: runtimeState.ceilingBytes,
        estimateBytes: runtimeState.bytesPredictor.globalEstimate(),
      });
      if (
        appliedTrim !== isTilesWindowTrimmed() ||
        Math.abs(bounds.maxBytesSize - cache.maxBytesSize) >
          TILES_LOAD_POLICY.cacheBoundsReapplyBytes
      ) {
        applyCacheBudget();
      }
    };

  const sampleMemoryPressure: ThreeTilesRuntimeServices["sampleMemoryPressure"] =
    () => {
      const now = performance.now();
      if (
        !runtimeState.allocationFailed &&
        !runtimeState.contextLost &&
        now - runtimeState.lastMemoryCheck <
          TILES_LOAD_POLICY.memoryCheckIntervalMs
      )
        return;
      runtimeState.lastMemoryCheck = now;
      if (
        now - lastSharedCeilingCheck >=
        TILES_LOAD_POLICY.memoryCheckIntervalMs
      ) {
        lastSharedCeilingCheck = now;
        const shared = synchronizeSharedCacheCeiling(
          runtimeState.cacheCeilingStorage,
          runtimeState.cacheCeilingMemory
        );
        if (shared && shared !== runtimeState.cacheCeilingMemory) {
          runtimeState.cacheCeilingMemory = shared;
          runtimeState.learnedCeilingBytes = shared.learnedBytes;
          const ceiling = resolvePooledCeiling();
          if (ceiling < runtimeState.ceilingBytes) {
            runtimeState.ceilingBytes = ceiling;
            runtimeState.meshDemandSweepPending = true;
            applyCacheBudget();
            dependencies.scheduleSettledMeshAudit();
            dependencies.requestRender();
          }
        }
      }
      const residentCache = dependencies.getRuntimeCache();
      if (runtimeState.cacheCeilingMemory && residentCache) {
        runtimeState.cacheCeilingMemory = recordCacheCeilingPeak(
          runtimeState.cacheCeilingMemory,
          residentCache.cachedBytes
        );
      }
      const recovery = runtimeState.allocationRecovery;
      if (
        runtimeState.allocationFailed &&
        recovery &&
        !runtimeState.contextLost &&
        now >= recovery.retryAt &&
        residentCache &&
        runtimeState.tiles &&
        (runtimeState.tiles.parseQueue as RuntimePriorityQueue).currJobs ===
          0 &&
        [...runtimeState.tiles.downloadQueue.originQueues.values()].every(
          (queue) => (queue as RuntimePriorityQueue).currJobs === 0
        )
      ) {
        const estimate = runtimeState.bytesPredictor.globalEstimate();
        // Far below the reduced ceiling the failure can be a temporary decode
        // buffer, even while a modest visible cut is fully pinned. Drain native
        // work and back off there; near the ceiling require actual reclamation.
        const lowResidency =
          recovery.failureBytes <=
          Math.max(
            estimate,
            TILES_LOAD_POLICY.cacheDriftSlackMinBytes,
            runtimeState.ceilingBytes * 0.5
          );
        const reclaimed =
          residentCache.cachedBytes <=
          recovery.failureBytes *
            (lowResidency ? 1 : CACHE_CEILING_FAILURE_FRACTION);
        const probeFits =
          residentCache.cachedBytes + estimate <=
          runtimeState.ceilingBytes * TILES_LOAD_POLICY.cacheRetentionFraction;
        if (reclaimed && probeFits) {
          runtimeState.allocationFailed = false;
          recovery.phase = MESH_ALLOCATION_RECOVERY_PHASE.PROBING;
        }
      }
      const wasPaused = runtimeState.memoryAdmissionPaused;
      // A tab-wide heap ratio includes Vite/HMR, MapLibre and unrelated app
      // state. It can start above the old threshold before the first mesh tile
      // and permanently set both queues to zero. The finite tile-cache budget
      // still bounds normal admission; only actual allocation or context failure
      // stops it here while per-tile loading stages are diagnosed.
      runtimeState.memoryAdmissionPaused =
        runtimeState.allocationFailed || runtimeState.contextLost;
      if (runtimeState.memoryAdmissionPaused && !wasPaused) {
        if (runtimeState.options.providesTerrain)
          runtimeState.meshDemandSweepPending = true;
        else dependencies.evictUnusedCacheItems();
        // Drop unfinished requests/parse buffers, never the visible replacement
        // parents or loaded caster coverage. Paused queues must not pin blobs.
        if (runtimeState.tiles && !runtimeState.options.providesTerrain) {
          for (const tile of [...runtimeState.tiles.loadingTiles]) {
            if (!runtimeState.tiles.visibleTiles.has(tile))
              runtimeState.tiles.lruCache.remove(tile);
          }
        }
      }
      if (runtimeState.options.providesTerrain && residentCache) {
        let loadedResidentBytes = 0;
        for (const tile of residentCache.itemList)
          if (
            tile.internal?.loadingState === LOADED_LOADING_STATE &&
            (tile as RuntimeTile).engineData?.scene
          )
            loadedResidentBytes += residentCache.getMemoryUsage(tile);
        runtimeState.loadedResidentBytes = loadedResidentBytes;
      }
      refreshPoolShare();
      // Over budget together: the others shrink to their shares now, not at
      // their next own sample (an idle window samples nothing).
      if (tilesWindowCachedBytes() > windowBudgetBytes())
        refreshTilesWindowPool(runtimeState);
      if (wasPaused && !runtimeState.memoryAdmissionPaused) {
        runtimeState.tiles?.dispatchEvent({ type: "needs-update" });
        dependencies.requestRender();
      }
    };

  const handleContextLost: ThreeTilesRuntimeServices["handleContextLost"] =
    () => {
      if (runtimeState.contextLost) return;
      runtimeState.contextLost = true;
      recordCacheCeilingFailure(CACHE_CEILING_REASON.CONTEXT_LOST);
      dependencies.applyRequestConcurrency();
    };

  const persistCacheCeilingMemory = () => {
    if (runtimeState.cacheCeilingMemory)
      writeCacheCeilingMemory(
        runtimeState.cacheCeilingStorage,
        runtimeState.cacheCeilingMemory
      );
  };
  const recordCacheCeilingFailure: ThreeTilesRuntimeServices["recordCacheCeilingFailure"] =
    (reason) => {
      const cached = dependencies.getRuntimeCache()?.cachedBytes ?? 0;
      const allocationWaiting =
        runtimeState.allocationRecovery?.phase ===
        MESH_ALLOCATION_RECOVERY_PHASE.WAITING;
      if (
        reason === CACHE_CEILING_REASON.ALLOCATION &&
        runtimeState.options.providesTerrain
      ) {
        if (allocationWaiting) {
          // Multiple jobs can fail in one paused episode. Preserve its first
          // deadline rather than pushing recovery away on every notification.
          runtimeState.meshDemandSweepPending = true;
          dependencies.scheduleSettledMeshAudit();
          return;
        }
        const failures = (runtimeState.allocationRecovery?.failures ?? 0) + 1;
        runtimeState.allocationRecovery = {
          failures,
          retryAt:
            performance.now() +
            Math.min(30_000, 1_000 * 2 ** Math.min(failures - 1, 5)),
          failureBytes: cached,
          phase: MESH_ALLOCATION_RECOVERY_PHASE.WAITING,
        };
        runtimeState.meshDemandSweepPending = true;
        // Failure can occur before the frame reaches its normal audit setup.
        // Arm that existing wakeup here, including when every queue is paused.
        dependencies.scheduleSettledMeshAudit();
      }
      if (reason === CACHE_CEILING_REASON.CONTEXT_LOST && allocationWaiting) {
        contextLossLearned = true;
        return;
      }
      if (runtimeState.contextLost && contextLossLearned) return;
      // The lesson is about the window: what its tilesets were granted
      // together, this one's limit plus what the others hold. A small tileset
      // failing next to a full mesh must not shrink the window to its share.
      const othersCached = tilesWindowOthersCachedBytes(runtimeState);
      const granted = Math.min(
        windowBudgetBytes(),
        runtimeState.ceilingBytes + othersCached
      );
      // A lost context with a mostly empty cache is a GPU reset or a
      // backgrounded tab, not a memory signal; only a well-filled window learns.
      if (
        reason === CACHE_CEILING_REASON.CONTEXT_LOST &&
        cached + othersCached < granted * 0.5
      )
        return;
      if (runtimeState.contextLost) contextLossLearned = true;
      const lesson = learnCacheCeiling(
        runtimeState.cacheCeilingStorage
          ? readCacheCeilingMemory(runtimeState.cacheCeilingStorage)
          : runtimeState.cacheCeilingMemory ?? EMPTY_CACHE_CEILING_MEMORY,
        granted * CACHE_CEILING_FAILURE_FRACTION,
        reason
      );
      if (lesson.learnedBytes === runtimeState.learnedCeilingBytes) return;
      runtimeState.learnedCeilingBytes = lesson.learnedBytes;
      if (runtimeState.cacheCeilingMemory) {
        runtimeState.cacheCeilingMemory = {
          ...lesson,
          probe: runtimeState.cacheCeilingMemory.probe,
        };
        persistCacheCeilingMemory();
      }
      runtimeState.ceilingBytes = Math.min(
        runtimeState.ceilingBytes,
        resolvePooledCeiling()
      );
      applyCacheBudget();
    };
  const endCacheCeilingSession: ThreeTilesRuntimeServices["endCacheCeilingSession"] =
    () => {
      if (!runtimeState.cacheCeilingMemory) return;
      const shared = runtimeState.cacheCeilingStorage
        ? readCacheCeilingMemory(runtimeState.cacheCeilingStorage)
        : runtimeState.cacheCeilingMemory;
      // A run under an older limit cannot recover a newer failure lesson.
      if (shared.learnedBytes !== runtimeState.learnedCeilingBytes) return;
      const peak = dependencies.getRuntimeCache()?.cachedBytes ?? 0;
      runtimeState.cacheCeilingMemory = endCacheCeilingSessionMemory(
        recordCacheCeilingPeak(
          { ...shared, probe: runtimeState.cacheCeilingMemory.probe },
          peak
        )
      );
      persistCacheCeilingMemory();
    };

  const handleContextRestored: ThreeTilesRuntimeServices["handleContextRestored"] =
    () => {
      runtimeState.contextLost = false;
      contextLossLearned = false;
      runtimeState.lastMemoryCheck = Number.NEGATIVE_INFINITY;
      dependencies.applyRequestConcurrency();
      if (!runtimeState.memoryAdmissionPaused) dependencies.runDownloadQueues();
    };

  const setCacheBudget: ThreeTilesRuntimeServices["setCacheBudget"] = (
    bytes?: number,
    cacheOptions?: CacheBudgetOptions
  ) => {
    const budget =
      bytes === undefined ? undefined : Math.max(0, Math.floor(bytes));
    const overflow =
      cacheOptions?.overflowBytes === undefined
        ? undefined
        : Math.max(0, Math.floor(cacheOptions.overflowBytes));
    const changed =
      budget !== runtimeState.styleCacheBudgetBytes ||
      overflow !== runtimeState.styleCacheOverflowBytes;
    // Debug controls replay this setter with unrelated settings. An identical
    // budget must not release an allocation pause or restart quality work.
    if (!changed) return;
    runtimeState.allocationFailed = false;
    runtimeState.allocationRecovery = null;
    runtimeState.lastMemoryCheck = Number.NEGATIVE_INFINITY;
    runtimeState.styleCacheBudgetBytes = budget;
    runtimeState.styleCacheOverflowBytes = overflow;
    runtimeState.ceilingBytes = resolvePooledCeiling();
    runtimeState.lastCacheGrowthAt = performance.now();
    dependencies.resetEffectiveErrorTarget();
    dependencies.requestShadowSelectionRefresh();
    applyCacheBudget();
    dependencies.applyRequestConcurrency();
    runtimeState.tiles?.dispatchEvent({ type: "needs-update" });
  };

  return {
    applyCacheBudget,
    joinWindowPool,
    reapplyCacheBoundsIfDrifted,
    sampleMemoryPressure,
    handleContextLost,
    recordCacheCeilingFailure,
    endCacheCeilingSession,
    handleContextRestored,
    setCacheBudget,
  };
}
