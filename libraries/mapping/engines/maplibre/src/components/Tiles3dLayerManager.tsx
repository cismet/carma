import type { TextureColorCorrection } from "@carma-commons/resources";
import { useEffect, useRef, useMemo } from "react";

import { useLibreContext } from "../contexts/LibreContext";
import {
  CITY_TERRAIN_SOURCE_ID,
  createTerrainSources,
  getCityMapConfig,
} from "../constants/wuppertalDefaultStyle";
import { MAPLIBRE_EVENT } from "../constants/mapEvents";
import { add3dPresence, remove3dPresence } from "../utils/threeDPresence";
import {
  notifySharedThreeSceneContentChanged,
  notifySharedThreeSceneRequestStateChanged,
  registerSharedThreeSceneRuntime,
} from "../lib/runtime/integrations/shared-three-scene-content-registry";
import { claimStandaloneTerrain } from "../lib/runtime/integrations/shared-three-terrain-registry";
import { fetchGroundElevationMeters } from "../lib/core/ground-elevation";
import { acquireSharedThreeScene } from "../lib/runtime/integrations/shared-three-scene-registry";
import { threeTilesRuntimeModule } from "../lib/runtime/integrations/tiles-runtime-loaders";
import { useTilesRuntimeModule } from "../hooks/useTilesRuntimeModule";
import {
  registerTiles3dRuntimeHandle,
  unregisterTiles3dRuntimeHandle,
} from "../lib/runtime/integrations/tiles3d-runtime-handles";
import { registerTiles3dPickTarget } from "../lib/runtime/integrations/tiles3d-pick-registry";
import {
  THREE_TILES_DEFAULT_REQUEST_CONCURRENCY,
  TILES_ERROR_TARGET_DEFAULT_PIXELS,
  TILES_MESH_ERROR_TARGET_DEFAULT_PIXELS,
  TILES_MESH_QUALITY_PROFILES,
  TILESET_MIN_RESOLUTION_DEFAULT_PX,
} from "../lib/runtime/integrations/three-tiles-runtime-config";
import { DEFAULT_MESH_BASE_ERROR_PIXELS } from "../lib/core/mesh-error-policy";
import { watchTilesetBuildingsShown } from "../lib/style-composition/tileset-ground-shadows";
import { TILES_LOAD_POLICY } from "../lib/core/tile-load-config";
import type { TilesetFaceShading } from "../lib/core/tileset-face-shading";
import {
  TILES3D_BASEMAP,
  type Tiles3dBasemap,
} from "../lib/core/tiles3d-basemap";
import type {
  ThreeTilesRuntime,
  TilesetEntryHint,
} from "../lib/runtime/integrations/three-tiles-runtime-types";
import type { TilesetCutout } from "../lib/runtime/integrations/three-tiles-runtime-cutout";
import {
  isTilesetSourceFormatReadable,
  type TilesetSourceFormat,
} from "../lib/runtime/integrations/tileset-source-formats";

/**
 * Far-plane floor for a standalone tileset whose ground could not be read from
 * the DEM: well below any ground in the state, see `keepFarPlane`.
 */
const STANDALONE_MIN_ELEVATION_FALLBACK_METERS = -500;

// ─────────────────────────────────────────────────────────────
//  Tiles3dLayerManager: mounts a 3D Tiles tileset named by a style.
//
//  The counterpart to ThreeLayerManager for tilesets rather than vector
//  sources. A style that only carries a tileset URL has no source and no
//  layers of its own, so there is nothing to query, nothing to sync and
//  nothing to rebuild: the layer goes on when the config arrives and comes off
//  when it goes away.
// ─────────────────────────────────────────────────────────────

/** What a style has to say for a tileset to be drawn. */
export interface Tiles3dConfig {
  renderMode: "tiles3d";
  colorCorrection?: TextureColorCorrection;
  /** The tileset.json, or the source a `format` reader understands. */
  tilesetUrl: string;
  /**
   * What `tilesetUrl` serves. Left out, 3D Tiles. `i3s` is an ArcGIS scene
   * layer (`…/SceneServer/layers/<n>`), read by the caged I3S reader; without
   * cage such a layer is not mounted.
   */
  format?: TilesetSourceFormat;
  /**
   * Metres added to every height by a `format` reader, to even out two data
   * sets whose height references differ. Ignored for 3D Tiles.
   */
  heightOffset?: number;
  /**
   * Draw and pick only one side of a polygon, so two overlapping meshes meet
   * along it (one keeps the inside, the other the outside). Changes apply
   * without rebuilding the tileset.
   */
  cutout?: TilesetCutout;
  /** Idle refinement target in pixels; lower asks for more detail. */
  errorTarget?: number;
  /** Mesh quality in CSS pixels; explicit targets override profile defaults. */
  qualityProfile?: keyof typeof TILES_MESH_QUALITY_PROFILES;
  /**
   * Error target of the first, coarse pass over a terrain-providing tileset
   * before loading the residual surface and refining to `errorTarget`.
   * Existing coverage remains until a complete replacement is ready.
   */
  baseErrorTarget?: number;
  /** Cold first-image request target; absent retains the runtime default. */
  firstImageErrorTarget?: number;
  /** Initial viewport target before regular extent/idle scheduling starts. */
  handoverErrorTarget?: number;
  /** Whole-extent resolution; absent uses the default, zero the entry hint. */
  tilesetMinResolutionPx?: number;
  /** Resident baseline share of the loader's memory grant, clamped to 5–15%. */
  baseCoverageMemoryShare?: number;
  /** Register the runtime for the diagnostics story (window.__carmaTiles3d). */
  diagnostics?: boolean;
  /**
   * Let the shadow simulation restyle this tileset like a building layer
   * while shadows are on: uniform colour, texture desaturation, colour
   * grading from the shadow controls. Off by default, so the appearance stays
   * what this block declares. Shadow reception still activates for unlit meshes.
   * Outlines always follow `outline`.
   */
  shadowBuildingStyle?: boolean;
  /**
   * The tileset's colours are precomputed light and shade. While shadows are
   * on, its buildings are drawn as plain white lit clay instead, so the real
   * sun is not added to a baked one. Same tiles, no second tileset needed.
   */
  bakedLighting?: boolean;
  /**
   * For a tileset of plain colours without baked light: shade walls and roof
   * slopes by the direction they face and, if wanted, paint them. Read when
   * the layer is created; the shadow simulation's sun takes over while it is on.
   */
  faceShading?: TilesetFaceShading;
  /** 0 to 1. */
  opacity?: number;
  /**
   * Decoded bytes the tileset may hold before the renderer starts evicting.
   * Left out, the layer's own default applies.
   */
  cacheBudgetBytes?: number;
  /**
   * Decoded bytes the cache may run past that budget before downloading is
   * refused. A tileset whose close views need more than the budget, a city
   * mesh for instance, raises this rather than the budget: eviction still
   * works off the budget, and only the headroom decides whether such a view
   * can finish. JSON cannot write `Infinity`, so a number large enough never
   * to be reached is how unbounded is asked for.
   */
  cacheOverflowBytes?: number;
  /**
   * Weight of this tileset when the 3D tilesets of a window share their
   * memory budget (default 1). Each tileset is guaranteed the budget times its
   * priority divided by the sum of all priorities, and may hold more while
   * the others leave room. A city mesh at 1 next to a surrounding mesh at 0.5
   * keeps two thirds of the budget, the surrounding mesh one third. Read when
   * the layer is created.
   */
  cachePriority?: number;
  /**
   * Draw the edges the tileset marks with `CESIUM_primitive_outline`. Defaults
   * to on, matching what Cesium does with the same tileset.
   */
  outline?: boolean;
  /** Colour of those edges, any CSS colour. */
  outlineColor?: string;
  /** 0 to 1 for the edges alone. */
  outlineOpacity?: number;
  /**
   * Metres this tileset may lie behind other 3D content and still be drawn
   * over it ("x-ray"). Meant for overlays on a photogrammetry mesh, such as
   * detected windows: where the mesh bulges a little in front of a pane, the
   * pane still shows. Each vertex keeps its screen position and takes its
   * depth from the point moved this far towards the camera. Left out or zero,
   * the tileset is depth tested as usual.
   */
  depthTolerance?: number;
  /**
   * Switch the map's terrain on when this layer arrives.
   *
   * A tileset carries absolute heights. Without terrain the reorientation is
   * given a ground height of zero, so the whole set hangs as far above the map
   * as the ground lies above sea level: around 200 m in Wuppertal, out of
   * frame. A style that cannot be read without terrain says so here instead of
   * being drawn wrong.
   */
  terrainMandatory?: boolean;
  /** The tileset itself supplies terrain, so separate Three.js terrain is redundant. */
  providesTerrain?: boolean;
  /**
   * How the map's own content meets the tileset. `labels` (default) drapes
   * the point labels over a terrain-providing tileset and needs MapLibre
   * terrain for the centre elevation. `none` shows the tileset on its own:
   * no drape, no MapLibre terrain, the tileset's ground anchors the map plane.
   */
  basemap?: Tiles3dBasemap;
  /** Root and residency hints for a paged hierarchy, see `TilesetEntryHint`. */
  entry?: TilesetEntryHint;
  /** Worker-backed static hierarchy cache; false loads tileset JSON natively. */
  hierarchyCache?: boolean;
  persistBaseTiles?: boolean;
}

export interface Tiles3dLayerManagerProps {
  config: Tiles3dConfig;
  /** The opacity the layer bar asked of this layer, 0 to 1. */
  layerOpacity?: number;
  /**
   * True once the tileset has drawn its buildings in the view and loading
   * has settled, false when the tileset goes away again. What lets the
   * style's baked ground shadows wait for the buildings.
   */
  onBuildingsShownChange?: (tilesetUrl: string, shown: boolean) => void;
}

export const resolveTiles3dErrorTarget = (
  config: Pick<
    Tiles3dConfig,
    "errorTarget" | "providesTerrain" | "qualityProfile"
  >
): number =>
  config.errorTarget ??
  (config.providesTerrain === true
    ? (config.qualityProfile &&
        TILES_MESH_QUALITY_PROFILES[config.qualityProfile]?.errorTarget) ??
      TILES_MESH_ERROR_TARGET_DEFAULT_PIXELS
    : TILES_ERROR_TARGET_DEFAULT_PIXELS);

/** A style config with every default the layer manager applies made explicit. */
export type ResolvedTiles3dConfig = Tiles3dConfig & {
  errorTarget: number;
  basemap: NonNullable<Tiles3dConfig["basemap"]>;
  outline: boolean;
  diagnostics: boolean;
  shadowBuildingStyle: boolean;
};

/**
 * Fill in a host's colour correction for a tileset URL whose style declares
 * none. A style's own `colorCorrection` always wins.
 */
export const withTilesetColorCorrection = <T extends Tiles3dConfig>(
  config: T,
  corrections: Readonly<Record<string, TextureColorCorrection>> | undefined
): T => {
  if (config.colorCorrection !== undefined) return config;
  const colorCorrection = corrections?.[config.tilesetUrl];
  return colorCorrection ? { ...config, colorCorrection } : config;
};

/**
 * Complete a style's `3d` block with the manager's defaults, so a legacy
 * style (`renderMode`, `tilesetUrl`, `terrainMandatory`) loads the way a fully
 * declared one does. A terrain-providing tileset gets the mesh loading
 * strategy: the base error target of the first pass and a residual resolution
 * for the whole extent. An explicit `tilesetMinResolutionPx: 0` keeps the
 * opt-out that defers to the `entry` hint. Other tilesets refine straight to
 * the error target, as before.
 */
export const resolveTiles3dConfig = (
  config: Tiles3dConfig
): ResolvedTiles3dConfig => {
  const providesTerrain = config.providesTerrain === true;
  const profile =
    providesTerrain && config.qualityProfile
      ? TILES_MESH_QUALITY_PROFILES[config.qualityProfile]
      : undefined;
  return {
    ...config,
    errorTarget: resolveTiles3dErrorTarget(config),
    baseErrorTarget:
      config.baseErrorTarget ??
      profile?.baseErrorTarget ??
      (providesTerrain ? DEFAULT_MESH_BASE_ERROR_PIXELS : undefined),
    tilesetMinResolutionPx:
      config.tilesetMinResolutionPx ??
      (providesTerrain ? TILESET_MIN_RESOLUTION_DEFAULT_PX : undefined),
    baseCoverageMemoryShare:
      config.baseCoverageMemoryShare ??
      (providesTerrain ? TILES_LOAD_POLICY.extentMemoryShare : undefined),
    basemap: config.basemap ?? TILES3D_BASEMAP.LABELS,
    outline: config.outline ?? true,
    diagnostics: config.diagnostics ?? false,
    shadowBuildingStyle: config.shadowBuildingStyle ?? false,
  };
};

/** Whether the map can still be asked about its layers, see ThreeLayerManager. */
function mapIsUsable(map: unknown): boolean {
  const candidate = map as { _removed?: boolean; style?: unknown } | null;
  return !!candidate && !candidate._removed && !!candidate.style;
}

export function Tiles3dLayerManager({
  config,
  layerOpacity,
  onBuildingsShownChange,
}: Tiles3dLayerManagerProps) {
  const { map } = useLibreContext();
  const runtimeRef = useRef<ThreeTilesRuntime | null>(null);
  const onBuildingsShownChangeRef = useRef(onBuildingsShownChange);
  onBuildingsShownChangeRef.current = onBuildingsShownChange;
  // Whether the terrain demand has been answered for this mount, see below.
  const terrainSettledRef = useRef(false);
  // Read while building a layer, which happens outside the effects that follow
  // the sliders and the style, so the first frame after a rebuild is already
  // at the right settings instead of flashing opaque or coarse.
  const layerOpacityRef = useRef<number | undefined>(layerOpacity);
  layerOpacityRef.current = layerOpacity;
  const resolved = useMemo(() => resolveTiles3dConfig(config), [config]);
  const configRef = useRef(resolved);
  configRef.current = resolved;
  // The tileset runtime is loaded with the first tileset; until it is there
  // the manager behaves as if it had not mounted yet.
  const runtimeModule = useTilesRuntimeModule(
    threeTilesRuntimeModule,
    !!config.tilesetUrl
  );

  // Native style-declared tilesets use the shared Three.js scene as well. This
  // is what lets the shadow add-on's directional light and shadow map reach
  // them; without the add-on, the shared scene keeps its regular ambient-only
  // rendering and no shadow light exists.
  //
  // The runtime is rebuilt only for another map, tileset or terrain role;
  // everything else reaches it through its setters below, so a slider does not
  // drop the tile cache.
  useEffect(() => {
    if (!map || !config.tilesetUrl || !mapIsUsable(map) || !runtimeModule)
      return;
    const { buildThreeTilesRuntime } = runtimeModule;
    if (!isTilesetSourceFormatReadable(config.format)) {
      console.warn("[tiles3d] no reader for tileset format, not mounted", {
        tilesetUrl: config.tilesetUrl,
        format: config.format,
      });
      return;
    }

    const initialConfig = configRef.current;
    console.debug("[tiles3d-debug] manager mount", {
      tilesetUrl: config.tilesetUrl,
      providesTerrain: config.providesTerrain,
    });
    const center = map.getCenter();
    const origin: [number, number] = [center.lng, center.lat];
    const runtimeId = `three-tiles-${config.tilesetUrl.replace(
      /[^a-zA-Z0-9_-]+/g,
      "-"
    )}`;
    const lease = acquireSharedThreeScene(map);
    let disposed = false;
    const groundProbe = new AbortController();
    let teardown: (() => void) | null = null;
    const standalone = initialConfig.basemap === TILES3D_BASEMAP.NONE;
    const build = (groundReferenceMeters: number | null) => {
      if (disposed) return;
      const runtime = buildThreeTilesRuntime(
        runtimeId,
        config.tilesetUrl,
        origin,
        {
          requestConcurrency: THREE_TILES_DEFAULT_REQUEST_CONCURRENCY,
          cameraLocalMount: true,
          cacheBudgetBytes: initialConfig.cacheBudgetBytes,
          cacheOverflowBytes: initialConfig.cacheOverflowBytes,
          cachePriority: initialConfig.cachePriority,
          outline: initialConfig.outline,
          outlineColor: initialConfig.outlineColor,
          outlineOpacity: initialConfig.outlineOpacity,
          providesTerrain: config.providesTerrain,
          mapStyleDrape: initialConfig.basemap,
          // The DEM answer anchors the ground before the first traversal; the
          // probe on arriving tiles is the fallback when no DEM is reachable.
          groundReferenceMeters: groundReferenceMeters ?? undefined,
          selfGroundReference: standalone && groundReferenceMeters === null,
          baseErrorTargetPixels: initialConfig.baseErrorTarget,
          baseCoverageMemoryShare: initialConfig.baseCoverageMemoryShare,
          firstImageErrorTargetPixels: initialConfig.firstImageErrorTarget,
          handoverErrorTargetPixels: initialConfig.handoverErrorTarget,
          diagnostics: initialConfig.diagnostics,
          entry: initialConfig.entry,
          hierarchyCache: initialConfig.hierarchyCache,
          sourceFormat: config.format,
          sourceHeightOffset: initialConfig.heightOffset,
          cutout: initialConfig.cutout,
          persistBaseTiles:
            initialConfig.persistBaseTiles ?? initialConfig.providesTerrain,
          persistCacheCeiling: true,
          colorCorrection: initialConfig.colorCorrection,
          shadowBuildingStyle: initialConfig.shadowBuildingStyle,
          bakedLighting: initialConfig.bakedLighting,
          faceShading: initialConfig.faceShading,
          onContentChanged: (changedBounds, changedRoots) =>
            notifySharedThreeSceneContentChanged(map, {
              bounds: changedBounds,
              roots: changedRoots,
            }),
          onRequestStateChange: () =>
            notifySharedThreeSceneRequestStateChanged(map),
        }
      );
      runtime.loading.setErrorTarget(
        initialConfig.errorTarget,
        initialConfig.baseErrorTarget
      );
      runtime.loading.setTilesetMinResolution(
        initialConfig.tilesetMinResolutionPx !== undefined &&
          initialConfig.tilesetMinResolutionPx > 0
          ? initialConfig.tilesetMinResolutionPx
          : null,
        initialConfig.baseCoverageMemoryShare
      );
      runtime.appearance.setOpacity(
        (initialConfig.opacity ?? 1) * (layerOpacityRef.current ?? 1)
      );
      runtime.appearance.setOutlineVisible(initialConfig.outline);
      runtime.appearance.setDepthTolerance(initialConfig.depthTolerance ?? 0);
      runtimeRef.current = runtime;
      registerTiles3dRuntimeHandle(map, runtimeId, runtime);
      lease.layer.addRuntime(runtime.scene);
      // What lets the camera restriction know the map has become three
      // dimensional. Clicks reach the tileset through its own pick target,
      // since the generic raycast registry holds three.js layers only.
      add3dPresence(map, runtimeId);
      const unregisterPickTarget = registerTiles3dPickTarget(
        map,
        runtimeId,
        config.tilesetUrl,
        runtime
      );
      const unregisterRuntime = registerSharedThreeSceneRuntime(
        map,
        runtime.scene
      );
      const releaseStandaloneTerrain = standalone
        ? claimStandaloneTerrain(map, runtimeId)
        : null;
      let buildingsShown = false;
      const stopWatchingBuildings = watchTilesetBuildingsShown({
        isDrawn: () => runtime.scene.isMainViewReady(),
        isSettled: () =>
          !map.isMoving() && runtime.loading.getRequestDemand() === 0,
        subscribe: (check) => {
          map.on(MAPLIBRE_EVENT.RENDER, check);
          return () => map.off(MAPLIBRE_EVENT.RENDER, check);
        },
        onShown: () => {
          buildingsShown = true;
          onBuildingsShownChangeRef.current?.(config.tilesetUrl, true);
        },
      });
      // Without MapLibre terrain the far plane sits one percent of the camera
      // distance below elevation zero, and this tileset's ground is anchored
      // at the DEM height of the layer origin: valleys below that plane were
      // clipped, a blank that climbed uphill with every zoom step. Terrain
      // normally feeds the minimum elevation; here the anchor height does.
      const minElevation = standalone
        ? groundReferenceMeters !== null
          ? -groundReferenceMeters
          : STANDALONE_MIN_ELEVATION_FALLBACK_METERS
        : null;
      const keepFarPlane = () => {
        if (minElevation === null || !mapIsUsable(map)) return;
        if (map.transform.minElevationForCurrentTile !== minElevation)
          map.transform.setMinElevationForCurrentTile(minElevation);
      };
      if (minElevation !== null) {
        keepFarPlane();
        map.on(MAPLIBRE_EVENT.MOVE, keepFarPlane);
        map.on(MAPLIBRE_EVENT.RENDER, keepFarPlane);
        // The matrices recompute on the next camera change; nudge one.
        const center = map.getCenter();
        map.jumpTo({ center: [center.lng + 1e-9, center.lat] });
        map.jumpTo({ center: [center.lng, center.lat] });
      }
      teardown = () => {
        runtimeRef.current = null;
        stopWatchingBuildings();
        if (buildingsShown)
          onBuildingsShownChangeRef.current?.(config.tilesetUrl, false);
        unregisterPickTarget();
        unregisterTiles3dRuntimeHandle(map, runtimeId);
        if (minElevation !== null) {
          map.off(MAPLIBRE_EVENT.MOVE, keepFarPlane);
          map.off(MAPLIBRE_EVENT.RENDER, keepFarPlane);
          if (
            mapIsUsable(map) &&
            map.transform.minElevationForCurrentTile === minElevation
          )
            map.transform.setMinElevationForCurrentTile(0);
        }
        releaseStandaloneTerrain?.();
        remove3dPresence(map, runtimeId);
        if (lease.layer.hasRuntime(runtime.scene.id)) {
          lease.layer.removeRuntime(runtime.scene.id);
        }
        // Unregistering notifies content listeners; they read the shared
        // layer's runtimes too, so it has to be out of the layer by then.
        unregisterRuntime();
      };
    };
    if (standalone) {
      // One DEM tile at the origin instead of MapLibre terrain for the whole
      // viewport. The host's background style declares the terrain source
      // (LibreMap builds it from the engine's own declaration). On a reload
      // the manager mounts between the frame that instantiates the source and
      // the frame that copies its TileJSON onto it, so the live instance
      // exists without `tiles` yet; the declaration is then the answer, and
      // `tiles`, `maxzoom` and `encoding` come from one consistent object.
      type TerrainSourceLike = {
        tiles?: string[];
        maxzoom?: number;
        encoding?: string;
      };
      const liveSource = map.getSource(CITY_TERRAIN_SOURCE_ID) as
        | TerrainSourceLike
        | undefined;
      const terrainSource: TerrainSourceLike | undefined = liveSource?.tiles
        ?.length
        ? liveSource
        : (createTerrainSources(getCityMapConfig())[CITY_TERRAIN_SOURCE_ID] as
            | TerrainSourceLike
            | undefined);
      const template = terrainSource?.tiles?.[0];
      if (template && terrainSource?.encoding !== "mapbox") {
        void fetchGroundElevationMeters(origin[0], origin[1], {
          tileUrlTemplate: template,
          maxzoom: terrainSource.maxzoom,
          signal: groundProbe.signal,
        }).then(build);
      } else build(null);
    } else build(null);
    return () => {
      disposed = true;
      groundProbe.abort();
      teardown?.();
      lease.release();
    };
  }, [
    map,
    config.tilesetUrl,
    config.format,
    config.heightOffset,
    config.providesTerrain,
    resolved.basemap,
    runtimeModule,
  ]);

  // Terrain is only ever switched on here, never off again: the way back
  // belongs to the terrain control, and so does the setting it persists.
  // Terrain-providing meshes still need MapLibre terrain so the host style's
  // raster and vector content remains draped at the correct elevation.
  //
  // It is answered once per mount. The style can still be loading when the
  // config arrives, which is why this listens on `styledata` at all, but
  // `LibreMap` already carries terrain across a `setStyle`, so a later style
  // change is never a reason to switch it on a second time. Without that guard
  // the next change to the layer list would undo a deliberate switch-off.
  useEffect(() => {
    if (!map) return;
    if (resolved.basemap === TILES3D_BASEMAP.NONE) {
      // A standalone tileset anchors its own ground; MapLibre terrain would
      // only stream DEM tiles nothing draws on.
      if (mapIsUsable(map) && map.getTerrain()) map.setTerrain(null);
      return;
    }
    if (!config.terrainMandatory && !config.providesTerrain) return;
    terrainSettledRef.current = false;

    const demandTerrain = () => {
      if (terrainSettledRef.current || !mapIsUsable(map)) return;
      if (map.getTerrain()) {
        terrainSettledRef.current = true;
        return;
      }
      // Still loading: the next styledata gets another go.
      if (!map.getSource(CITY_TERRAIN_SOURCE_ID)) return;
      map.setTerrain({ source: CITY_TERRAIN_SOURCE_ID, exaggeration: 1 });
      terrainSettledRef.current = true;
    };

    demandTerrain();
    map.on("styledata", demandTerrain);

    return () => {
      map.off("styledata", demandTerrain);
    };
  }, [map, resolved.basemap, config.terrainMandatory, config.providesTerrain]);

  useEffect(() => {
    runtimeRef.current?.loading.setErrorTarget(
      resolved.errorTarget,
      resolved.baseErrorTarget
    );
  }, [resolved.errorTarget, resolved.baseErrorTarget]);

  useEffect(() => {
    runtimeRef.current?.loading.setTilesetMinResolution(
      resolved.tilesetMinResolutionPx !== undefined &&
        resolved.tilesetMinResolutionPx > 0
        ? resolved.tilesetMinResolutionPx
        : null,
      resolved.baseCoverageMemoryShare
    );
  }, [resolved.tilesetMinResolutionPx, resolved.baseCoverageMemoryShare]);

  useEffect(() => {
    runtimeRef.current?.loading.setCacheBudget(config.cacheBudgetBytes, {
      overflowBytes: config.cacheOverflowBytes,
    });
  }, [config.cacheBudgetBytes, config.cacheOverflowBytes]);

  useEffect(() => {
    runtimeRef.current?.appearance.setOutlineVisible(config.outline ?? true);
  }, [config.outline]);

  // the config is a new object after every style build; the runtime leaves a
  // cutout alone that asks for the same
  useEffect(() => {
    runtimeRef.current?.appearance.setCutout(config.cutout);
  }, [config.cutout]);

  useEffect(() => {
    runtimeRef.current?.appearance.setOutlineStyle({
      color: config.outlineColor ?? 0x000000,
      opacity: config.outlineOpacity ?? 1,
    });
  }, [config.outlineColor, config.outlineOpacity]);

  useEffect(() => {
    runtimeRef.current?.appearance.setDepthTolerance(
      config.depthTolerance ?? 0
    );
  }, [config.depthTolerance]);

  // The layer bar's slider reaches a 2D layer as paint properties, which a
  // custom layer has none of, so it is multiplied in here the way the three.js
  // building layers do it.
  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    runtime.appearance.setOpacity((config.opacity ?? 1) * (layerOpacity ?? 1));
  }, [config.opacity, layerOpacity]);

  return null;
}

export default Tiles3dLayerManager;
