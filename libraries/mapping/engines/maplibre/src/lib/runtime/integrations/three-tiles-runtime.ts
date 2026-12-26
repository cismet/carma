import { MESH_TILE_WAIT_ROLE } from "../../core/mesh-tile-wait";
import { MAP_STYLE_PROJECTION_BLEND } from "../../core/shared-three-scene-types";
import { TILES3D_BASEMAP } from "../../core/tiles3d-basemap";
import { createThreeTilesAppearance } from "./three-tiles-runtime-appearance";
import { createThreeTilesDebug } from "./three-tiles-runtime-debug";
import { createThreeTilesLifecycle } from "./three-tiles-runtime-lifecycle";
import { createThreeTilesLoading } from "./three-tiles-runtime-loading";
import { createThreeTilesPicking } from "./three-tiles-runtime-picking";
import { createThreeTilesProjection } from "./three-tiles-runtime-projection";
import { createThreeTilesCutout } from "./three-tiles-runtime-cutout";
import {
  collectTilesetFloorRoots,
  createThreeTilesRuntimeCoverageDiagnostics,
  getTilesetFloorContentRevision,
} from "./three-tiles-runtime-coverage";
import { createThreeTilesShadows } from "./three-tiles-runtime-shadows";
import { createThreeTilesSpatial } from "./three-tiles-runtime-spatial";
import { createThreeTilesSurfaceReady } from "./three-tiles-runtime-surface-ready";
import { createThreeTilesRuntimeState } from "./three-tiles-runtime-state";
import { createThreeTilesSurfaces } from "./three-tiles-runtime-surfaces";
import { LOADED_LOADING_STATE } from "./three-tiles-runtime-vendor";
import type {
  RuntimeLruCache,
  RuntimeTile,
  RuntimeTilesRenderer,
  ThreeTilesRuntime,
  ThreeTilesRuntimeOptions,
} from "./three-tiles-runtime-types";

/**
 * Compose the 3D Tiles integration; policy and render work belong to its owners.
 * Decision: explicit, instance-local state slices and callbacks keep construction
 * inert and avoid runtime import cycles. Stable control groups are separate from
 * the engine adapter; see README.md#shared-threejs-scene-and-runtime-api.
 */
export function buildThreeTilesRuntime(
  layerId: string,
  tilesetUrl: string,
  originLngLat: [number, number],
  options: ThreeTilesRuntimeOptions = {}
): ThreeTilesRuntime {
  const state = createThreeTilesRuntimeState(
    layerId,
    tilesetUrl,
    originLngLat,
    options
  );
  const cutout = createThreeTilesCutout({
    uniforms: state.cutoutUniforms,
    getEcefFrame: () => state.tiles?.group ?? null,
    requestRepaint: () => state.map?.triggerRepaint(),
    // shadows are kept until the content changes, and the cut houses throw some
    onMaskChanged: () => {
      if (state.disposed) return;
      appearance.refreshRenderedMaterials(state.orientationGroup);
      state.meshContentRevision += 1;
      shadows.invalidateShadowRegionRevisions();
      state.options.onContentChanged?.();
    },
  });
  cutout.setCutout(options.cutout);
  state.cutoutTiles.isBoxCutAway = cutout.isBoxCutAway;
  state.cutoutTiles.getRevision = cutout.getRevision;
  state.cutoutTiles.isActive = cutout.isActive;
  const coverageDiagnostics = createThreeTilesRuntimeCoverageDiagnostics();
  let coverageSampledAt = Number.NEGATIVE_INFINITY;
  let floorCacheFrame = Number.NaN;
  let floorCacheError = Number.NaN;
  let floorCacheContentRevision = "";
  let floorCacheRevision = 0;
  let floorRoots: ReturnType<typeof collectTilesetFloorRoots> = [];
  const getCoverageStatus = () => {
    const now = performance.now();
    if (now - coverageSampledAt < 500)
      return coverageDiagnostics.getCoverageStatus();
    coverageSampledAt = now;
    const tiles = state.tiles;
    const root = tiles?.root;
    const frame = tiles?.frameCount ?? -1;
    const contentRevision = getTilesetFloorContentRevision(
      floorRoots,
      state.deferred
    );
    if (
      root &&
      (frame !== floorCacheFrame ||
        state.extentGeometricError !== floorCacheError ||
        contentRevision !== floorCacheContentRevision)
    ) {
      floorRoots = collectTilesetFloorRoots(root, state.extentGeometricError);
      floorCacheFrame = frame;
      floorCacheError = state.extentGeometricError;
      floorCacheContentRevision = getTilesetFloorContentRevision(
        floorRoots,
        state.deferred
      );
      floorCacheRevision += 1;
    } else if (!root && floorRoots.length > 0) {
      floorRoots = [];
      floorCacheFrame = frame;
      floorCacheError = state.extentGeometricError;
      floorCacheContentRevision = "";
      floorCacheRevision += 1;
    }
    const enabled =
      state.runtimeVisible && state.options.providesTerrain === true;
    const sourcePendingMetadata =
      enabled &&
      (!root?.internal || !Number.isFinite(state.extentGeometricError));
    const cache = tiles?.lruCache as RuntimeLruCache | undefined;
    const stats = tiles?.stats;
    const renderer = tiles as RuntimeTilesRenderer | null;
    const demandedTiles = new Set([
      ...(renderer?.usedSet ?? []),
      ...(renderer?.loadingTiles ?? []),
    ]);
    const seamTiles = [...demandedTiles].filter((tile) => {
      const candidate = tile as RuntimeTile;
      // Native traverseFunctions stamps this field; its declaration omits it.
      const traversal = candidate.traversal as RuntimeTile["traversal"] & {
        lastFrameVisited?: number;
      };
      return (
        candidate.idleRing === true &&
        candidate.idleRingIndex === 1 &&
        traversal?.lastFrameVisited === frame &&
        candidate.internal?.hasRenderableContent === true
      );
    });
    const materials = tiles?.getPluginByName(
      "CARMA_DEFERRED_TILE_MATERIALS"
    ) as { isReady: (tile: RuntimeTile) => boolean } | null | undefined;
    let floorResidentTiles = 0;
    let floorResidentBytes = 0;
    let baseResidentTiles = 0;
    let baseResidentBytes = 0;
    const floorRootSet = new Set(floorRoots);
    if (cache && state.extentGeometricError > 0) {
      for (const tile of cache.itemList) {
        const candidate = tile as RuntimeTile;
        if (
          tile.geometricError < state.extentGeometricError ||
          tile.internal?.loadingState !== LOADED_LOADING_STATE ||
          !candidate.engineData?.scene
        )
          continue;
        const bytes = cache.getMemoryUsage(tile);
        baseResidentTiles += 1;
        baseResidentBytes += bytes;
        if (floorRootSet.has(tile)) {
          floorResidentTiles += 1;
          floorResidentBytes += bytes;
        }
      }
    }
    return coverageDiagnostics.update({
      traversalRevision: floorCacheRevision,
      enabled,
      sourcePendingMetadata,
      floorArmed: state.extentFloorArmed,
      visibleBaseReady: state.meshBaseCoverageReady,
      floorRoots,
      deferredTiles: state.deferred,
      seamTiles,
      closureCoverage: state.shadowView ? state.meshShadowReserve : undefined,
      isDemanded: (tile) => demandedTiles.has(tile),
      isResident: (tile) =>
        tiles?.lruCache.has(tile) === true &&
        tile.internal?.loadingState === LOADED_LOADING_STATE,
      isRenderable: (tile) => {
        const candidate = tile as RuntimeTile;
        return (
          candidate.internal?.loadingState === LOADED_LOADING_STATE &&
          candidate.internal.hasRenderableContent === true &&
          !!candidate.engineData?.scene &&
          (!materials || materials.isReady(candidate))
        );
      },
      displayed: state.displayedMeshFrontier,
      pending: state.extentFloorPending,
      queued: stats?.queued ?? 0,
      downloading: stats?.downloading ?? 0,
      parsing: stats?.parsing ?? 0,
      requestedErrorTarget: state.requestedErrorTarget,
      effectiveErrorTarget: state.effectiveErrorTarget,
      paused: state.loadingPaused || state.memoryAdmissionPaused,
      cacheBytes: cache?.cachedBytes ?? 0,
      ceilingBytes: state.ceilingBytes,
      floorResidentTiles,
      floorResidentBytes,
      baseResidentTiles,
      baseResidentBytes,
    });
  };
  // Callbacks may reference later owners, but factories only construct closures.
  // Engine subscriptions and traversal start in onAdd, after all owners exist.
  const loading = createThreeTilesLoading(state, {
    reportTileRecovery: (...args) => debug.reportTileRecovery(...args),
    applyPendingShadowView: (...args) =>
      shadows.applyPendingShadowView(...args),
    getTileRequestPriority: (...args) =>
      spatial.getTileRequestPriority(...args),
    getTileCameraDemand: (...args) => spatial.getTileCameraDemand(...args),
    requestShadowSelectionRefresh: (...args) =>
      shadows.requestShadowSelectionRefresh(...args),
    setShadowSelectionEnabled: (...args) =>
      shadows.setShadowSelectionEnabled(...args),
    isTileInMainView: (...args) => spatial.isTileInMainView(...args),
    getTileObserverDemand: (...args) => spatial.getTileObserverDemand(...args),
    maybeEnableShadowSelection: (...args) =>
      shadows.maybeEnableShadowSelection(...args),
    isTileInPrefetchMargin: (...args) =>
      spatial.isTileInPrefetchMargin(...args),
    getTileCenterness: (...args) => spatial.getTileCenterness(...args),
    getTileScreenError: (...args) => spatial.getTileScreenError(...args),
  });
  const appearance = createThreeTilesAppearance(state, {
    resolveRenderSide: (...args) => surfaces.resolveRenderSide(...args),
    asMaterialArray: (...args) => surfaces.asMaterialArray(...args),
    normalizeSeparatedBuildingSurfaces: (...args) =>
      surfaces.normalizeSeparatedBuildingSurfaces(...args),
    patchMaterialForProjection: (...args) =>
      projection.patchMaterialForProjection(...args),
    applyCacheBudget: (...args) => loading.applyCacheBudget(...args),
  });
  const spatial = createThreeTilesSpatial(state, {
    getStableTileId: (...args) => debug.getStableTileId(...args),
    getTileLoadReason: (...args) => shadows.getTileLoadReason(...args),
    getTileDiagnosticSteps: (...args) => debug.getTileDiagnosticSteps(...args),
  });
  const isSurfaceReadyAlong = createThreeTilesSurfaceReady(state, {
    getTileObserverDemand: (...args) => spatial.getTileObserverDemand(...args),
  });
  const projection = createThreeTilesProjection(state);
  const picking = createThreeTilesPicking(state, {
    isCutAway: cutout.isCutAway,
  });
  const surfaces = createThreeTilesSurfaces(state);
  const shadows = createThreeTilesShadows(state, {
    isTileInMainView: (...args) => spatial.isTileInMainView(...args),
    isChildUnloadable: (...args) => spatial.isChildUnloadable(...args),
    updateRootWorldBounds: (...args) => spatial.updateRootWorldBounds(...args),
    updateFrameFromTiles: () => spatial.updateFrameFromTiles(),
    getTileScreenError: (...args) => spatial.getTileScreenError(...args),
    getStableTileId: (...args) => debug.getStableTileId(...args),
    getTileCenterness: (...args) => spatial.getTileCenterness(...args),
    getTileDebugId: (...args) => debug.getTileDebugId(...args),
    recordTileWait: (...args) => debug.recordTileWait(...args),
    requestRender: (...args) => loading.requestRender(...args),
    isPipelineIdle: (...args) => loading.isPipelineIdle(...args),
    applyRequestConcurrency: (...args) =>
      loading.applyRequestConcurrency(...args),
    notifyRequestStateChange: (...args) =>
      loading.notifyRequestStateChange(...args),
  });
  const debug = createThreeTilesDebug(state, {
    isTileInMainView: (...args) => spatial.isTileInMainView(...args),
    updateRootWorldBounds: (...args) => spatial.updateRootWorldBounds(...args),
    createReceiverSnapshot: (...args) =>
      shadows.createReceiverSnapshot(...args),
    getTileScreenError: (...args) => spatial.getTileScreenError(...args),
    peekShadowRegionRevision: (...args) =>
      shadows.peekShadowRegionRevision(...args),
  });
  const lifecycle = createThreeTilesLifecycle(state, {
    recordTileRequestTrace: (...args) => debug.recordTileRequestTrace(...args),
    reportTileRecovery: (...args) => debug.reportTileRecovery(...args),
    resetMeshCameraObjectives: () => spatial.resetMeshCameraObjectives(),
    isTileNeededForMeshCoverage: (...args) =>
      spatial.isTileNeededForMeshCoverage(...args),

    isTileInPrefetchMargin: (...args) =>
      spatial.isTileInPrefetchMargin(...args),
    recordCacheCeilingFailure: (...args) =>
      loading.recordCacheCeilingFailure(...args),
    endCacheCeilingSession: () => loading.endCacheCeilingSession(),
    getTileRequestPriority: (...args) =>
      spatial.getTileRequestPriority(...args),
    getTileCameraDemand: (...args) => spatial.getTileCameraDemand(...args),
    getTileDebugProgress: (...args) => debug.getTileDebugProgress(...args),
    reportFrameTelemetry: (...args) => debug.reportFrameTelemetry(...args),
    recordTileRequestDecision: (...args) =>
      debug.recordTileRequestDecision(...args),
    recordTileWait: (...args) => debug.recordTileWait(...args),
    drainTileWaitEvents: () => debug.drainTileWaitEvents(),
    beginTileWaitObservation: () => debug.beginTileWaitObservation(),
    endTileWaitObservation: () => debug.endTileWaitObservation(),
    refreshRenderedMaterials: (...args) =>
      appearance.refreshRenderedMaterials(...args),
    applyMaterialFlags: (...args) => appearance.applyMaterialFlags(...args),
    readModelFrameBounds: (...args) => spatial.readModelFrameBounds(...args),
    updateFrameFromTiles: () => spatial.updateFrameFromTiles(),
    invalidateShadowRegionRevisions: (...args) =>
      shadows.invalidateShadowRegionRevisions(...args),
    reapplyCacheBoundsIfDrifted: (...args) =>
      loading.reapplyCacheBoundsIfDrifted(...args),
    applyRequestConcurrency: (...args) =>
      loading.applyRequestConcurrency(...args),
    applyTilesetMinResolution: () => loading.applyTilesetMinResolution(),
    notifyRequestStateChange: (...args) =>
      loading.notifyRequestStateChange(...args),
    requestRender: (...args) => loading.requestRender(...args),
    restoreClayMaterials: (...args) => appearance.restoreClayMaterials(...args),
    restoreLitTextureMaterials: (...args) =>
      appearance.restoreLitTextureMaterials(...args),
    clearKickstartTimer: (...args) => loading.clearKickstartTimer(...args),
    scheduleRequestBackoffRecovery: (...args) =>
      loading.scheduleRequestBackoffRecovery(...args),
    maybeEnableShadowSelection: (...args) =>
      shadows.maybeEnableShadowSelection(...args),
    resetDeferredTiles: (...args) => loading.resetDeferredTiles(...args),
    requestShadowSelectionRefresh: (...args) =>
      shadows.requestShadowSelectionRefresh(...args),
    recordTileIteration: (...args) => debug.recordTileIteration(...args),
    applyTileDeferral: (...args) => loading.applyTileDeferral(...args),
    isTileInMainView: (...args) => spatial.isTileInMainView(...args),
    getTileObserverDemand: (...args) => spatial.getTileObserverDemand(...args),
    assignTilePriority: (...args) => loading.assignTilePriority(...args),
    handleWireBytes: (...args) => loading.handleWireBytes(...args),
    syncTileDebugOverlay: (...args) => debug.syncTileDebugOverlay(...args),
    applyCacheBudget: (...args) => loading.applyCacheBudget(...args),
    joinWindowPool: (...args) => loading.joinWindowPool(...args),
    initialEffectiveErrorTarget: (...args) =>
      loading.initialEffectiveErrorTarget(...args),
    applyEffectiveErrorTarget: (...args) =>
      loading.applyEffectiveErrorTarget(...args),
    runDownloadQueues: (...args) => loading.runDownloadQueues(...args),
    handleContextLost: (...args) => loading.handleContextLost(...args),
    handleContextRestored: (...args) => loading.handleContextRestored(...args),
    handleVisibilityChange: (...args) =>
      loading.handleVisibilityChange(...args),
    syncProjector: (...args) => {
      projection.syncProjector(...args);
      cutout.sync();
    },
    prepareViewFrustums: (...args) => spatial.prepareViewFrustums(...args),
    getTileScreenError: (...args) => spatial.getTileScreenError(...args),
    getTileRingIndex: (...args) => spatial.getTileRingIndex(...args),
    advanceMeshShadowCorridors: (...args) =>
      shadows.advanceMeshShadowCorridors(...args),
    maybeFinalizeShadowSelection: (...args) =>
      shadows.maybeFinalizeShadowSelection(...args),
    measureUsedBytesMain: (...args) => loading.measureUsedBytesMain(...args),
    mainViewConverged: (...args) => spatial.mainViewConverged(...args),
    mainViewWithinErrorFactor: (...args) =>
      spatial.mainViewWithinErrorFactor(...args),
    applyErrorTargetPolicy: (...args) =>
      loading.applyErrorTargetPolicy(...args),
    sweepSettledMeshDemand: (...args) =>
      loading.sweepSettledMeshDemand(...args),
    scheduleSettledMeshAudit: (...args) =>
      loading.scheduleSettledMeshAudit(...args),
    prioritizeQueuedTiles: (...args) => loading.prioritizeQueuedTiles(...args),
    clearErrorTargetTimer: (...args) => loading.clearErrorTargetTimer(...args),
    clearHiddenWipeTimer: (...args) => loading.clearHiddenWipeTimer(...args),
    disposeClayState: (...args) => appearance.disposeClayState(...args),
    disposeLitTextureState: (...args) =>
      appearance.disposeLitTextureState(...args),
    restoreShadowSides: (...args) => appearance.restoreShadowSides(...args),
  });
  const runtime: ThreeTilesRuntime = {
    scene: {
      id: state.layerId,
      originLngLat: state.originLngLat,
      root: state.orientationGroup,
      mountsOnLocalFrame: state.options.cameraLocalMount === true,
      // The tiles group holds the tileset in ECEF; the reorientation plugin,
      // the ground reference and the local-frame mount sit above it.
      getEcefFrame: () => state.tiles?.group ?? null,
      getOpacity: () => state.opacity,
      providesTerrain: state.options.providesTerrain === true,
      receivesMapStyleTexture:
        state.options.providesTerrain === true &&
        state.options.mapStyleDrape !== TILES3D_BASEMAP.NONE
          ? (material) => !surfaces.isRenderedBuildingSurface(material)
          : false,
      mapStyleProjectionBlend:
        state.options.providesTerrain === true &&
        state.options.mapStyleDrape !== TILES3D_BASEMAP.NONE
          ? MAP_STYLE_PROJECTION_BLEND.OVERLAY
          : undefined,
      mapStyleProjectionVersion: appearance.mapStyleProjectionVersion,
      onAdd: lifecycle.onAdd,
      update: (frame) => {
        picking.observeFrame(frame);
        lifecycle.update(frame);
      },
      dispose: () => {
        picking.dispose();
        lifecycle.dispose();
      },
      hasRenderableContent: lifecycle.hasRenderableContent,
      setErrorTarget: loading.setErrorTarget,
      setErrorTargetOverride: loading.setErrorTargetOverride,
      getErrorTarget: loading.getErrorTarget,
      setCacheBudget: loading.setCacheBudget,
      getRequestDemand: loading.getRequestDemand,
      prefetchZoom: lifecycle.prefetchZoom,
      setPrefetchCameraView: lifecycle.setPrefetchCameraView,
      getMotionPrefetchStats: lifecycle.getMotionPrefetchStats,
      setShadowSimulationStyle: appearance.setShadowSimulationStyle,
      setShadowView: shadows.setShadowView,
      isShadowRegionReady: shadows.isShadowRegionReady,
      getShadowRegionRevision: shadows.getShadowRegionRevision,
      getShadowRegionDiagnostics: shadows.getShadowRegionDiagnostics,
      isSurfaceReadyAlong,
      isMainViewReady: spatial.isMainViewReady,
      isBaseViewReady: () => state.meshBaseCoverageReady,
      getViewElevationRange: spatial.getViewElevationRange,
      getActiveTileVolumes: spatial.getActiveTileVolumes,
      onShadowPresented: (time) => {
        for (const tile of state.tiles?.visibleTiles ?? []) {
          const progress = state.tileDebugProgress.get(tile);
          if (
            progress &&
            (state.shadowView
              ? state.committedMeshCasterFrontier.has(tile)
              : progress.visibleAt !== undefined)
          ) {
            progress.shadowPresentedAt ??= time;
            debug.recordTileWait(tile, MESH_TILE_WAIT_ROLE.SHADOW, null);
          }
        }
      },
      setTileBoundsVisible: debug.setTileBoundsVisible,
    },
    appearance: {
      setVisible: lifecycle.setVisible,
      setProjector: projection.setProjector,
      setCutout: cutout.setCutout,
      setWhiteShading: appearance.setWhiteShading,
      setClayMaterial: appearance.setClayMaterial,
      setClayColor: appearance.setClayColor,
      setOpacity: appearance.setOpacity,
      setWireframe: appearance.setWireframe,
      setOutlineVisible: appearance.setOutlineVisible,
      setOutlineStyle: appearance.setOutlineStyle,
      setDepthTolerance: appearance.setDepthTolerance,
    },
    loading: {
      setErrorTarget: loading.setErrorTarget,
      setErrorTargetOverride: loading.setErrorTargetOverride,
      getErrorTarget: loading.getErrorTarget,
      setCacheBudget: loading.setCacheBudget,
      setRequestConcurrency: loading.setRequestConcurrency,
      getRequestDemand: loading.getRequestDemand,
      setPaused: (paused) => {
        state.loadingPaused = paused;
        loading.applyRequestConcurrency();
        state.tiles?.dispatchEvent({ type: "needs-update" });
      },
      setFoveation: (weight) => {
        state.foveationWeight = Math.max(0, weight);
        state.tiles?.dispatchEvent({ type: "needs-update" });
      },
      setTilesetMinResolution: (
        px,
        memoryShare = state.options.baseCoverageMemoryShare
      ) => {
        if (memoryShare !== state.options.baseCoverageMemoryShare) {
          state.options.baseCoverageMemoryShare = memoryShare;
          state.appliedTilesetMinResolutionPx = Number.NaN;
        }
        state.tilesetMinResolutionPx = px;
        loading.applyTilesetMinResolution();
      },
      setParseConcurrency: (jobs) => {
        state.normalParseConcurrency = Math.max(1, Math.floor(jobs));
        loading.applyRequestConcurrency();
      },
      getMemoryErrorTarget: () => state.memoryErrorTarget,
      getCoverageStatus,
      getDrawStatus: lifecycle.getDrawStatus,
    },
    placement: {
      originMerc: state.originMerc,
      mScale: state.mScale,
      setHeightOffset: lifecycle.setHeightOffset,
      getHeightOffset: () => state.offsetGroup.position.y,
    },
    picking: {
      raycast: picking.raycast,
      highlight: picking.highlight,
      unhighlight: picking.unhighlight,
    },
    debug: {
      readState: debug.readState,
      setDiagnosticsEnabled: debug.setDiagnosticsEnabled,
      setTelemetryEnabled: debug.setTelemetryEnabled,
      setTileBoundsVisible: debug.setTileBoundsVisible,
    },
  };
  state.hostHandle = runtime;
  return runtime;
}
