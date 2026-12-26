import type { Map as MaplibreMap } from "maplibre-gl";

import {
  getMeshLabelPaint,
  isMeshStyledLabelLayer,
  isMeshMapStyleLayerHidden,
  MESH_MAP_STYLE,
  type MeshLabelPaintProperty,
} from "../../core/mesh-map-style";
import { isMeshGroundLayer } from "../../core/mesh-ground-style";
import { isTerrainMapStyleLayerHidden } from "../../core/terrain-map-style";
import { MAPLIBRE_EVENT } from "../../../constants/mapEvents";
import { MESH_GROUND_CAPTURE_LAYER_ID } from "./mesh-ground-underlay";
import { buildSharedThreeSceneLayer } from "./shared-three-scene-layer";
import { subscribeSharedThreeSceneContent } from "./shared-three-scene-content-registry";
import {
  MAP_STYLE_PROJECTION_BLEND,
  type SharedThreeSceneLayer,
  type SharedThreeSceneRuntime,
} from "../../core/shared-three-scene-types";
import {
  isMapStyleContourLineLayer,
  isMapStylePointLabelLayer,
  type RuntimeStyleLayer,
} from "./map-style-layer-suppression";

export const SHARED_SCENE_LAYER_ID = "carma-shared-three-scene";
const SHARED_SCENE_ENTRY_VERSION = 21;
/**
 * Label maintenance walks every style layer and may write visibility and
 * paint. MapLibre schedules a repaint per write and that repaint's `idle`
 * lands here again, so the maintenance is rate limited instead of running on
 * every style or idle event.
 */
const LABEL_OVERLAY_MAINTENANCE_INTERVAL_MS = 1000;

type PointLabelLayersCache = {
  orderSignature: string;
  layers: RuntimeStyleLayer[];
};

type SharedSceneEntry = {
  version: number;
  layer: SharedThreeSceneLayer;
  references: number;
  disposed: boolean;
  /** Prevent a synchronous style event from re-entering `map.addLayer`. */
  mountingLayer: boolean;
  /** Stops following runtime registrations, see `subscribeRuntimeChanges`. */
  unsubscribeContent: (() => void) | null;
  /** All style layers, reused until the layer list changes. */
  styleLayersCache: PointLabelLayersCache | null;
  labelMaintenanceTimer: ReturnType<typeof setTimeout> | null;
  lastLabelMaintenanceMs: number;
  savedPointLabelVisibilities: Map<string, SavedPointLabelVisibility>;
  locationLabelColorRequests: Map<symbol, string>;
  pointLabelOverlayVisibilityRequests: Map<symbol, boolean>;
  /** Line labels (street names, contour numbers) restyled on a textured mesh. */
  meshLabelStyleRequests: Map<symbol, boolean>;
  mapStylePresentationRequests: Set<symbol>;
  elevationVisibilityRequests: Map<symbol, readonly [boolean, boolean]>;
  savedMeshLabelPaint: Map<string, SavedMeshLabelPaint>;
  /** Fills, strokes and rasters hidden below Three while a mesh is draped. */
  savedMeshDrapeVisibilities: Map<string, SavedPointLabelVisibility>;
  savedContourOpacities: Map<string, SavedPointLabelVisibility>;
  /** MapLibre terrain whose tile skirts are switched off while Three draws the ground. */
  terrainFramePatch: TerrainFramePatch | null;
  /** Rate-limited maintenance; safe to register as a MapLibre listener. */
  ensureLayer: (event?: unknown) => void;
  /** Immediate maintenance for user-driven changes. */
  ensureLayerNow: () => void;
};

type SavedPointLabelVisibility = {
  signature: string;
  original: unknown;
};

type SavedMeshLabelPaint = {
  layerId: string;
  property: MeshLabelPaintProperty;
  signature: string;
  original: unknown;
  applied: unknown;
};

type MapLibreTerrainWithFrame = {
  _meshCache?: Record<string, unknown>;
  getMeshFrameDelta?: (zoom: number) => number;
  tileManager?: { freeRtt?: () => void };
};

type TerrainFramePatch = {
  terrain: MapLibreTerrainWithFrame;
  inherited: boolean;
  original: MapLibreTerrainWithFrame["getMeshFrameDelta"];
};

/** Drop terrain meshes and their render-to-texture pass after frame changes. */
const invalidateMapLibreTerrainMeshes = (
  terrain: MapLibreTerrainWithFrame
): void => {
  terrain._meshCache = {};
  terrain.tileManager?.freeRtt?.();
};

/** `text-size` is a layout property; the rest is paint. */
const MESH_LABEL_LAYOUT_PROPERTIES = new Set<MeshLabelPaintProperty>([
  "text-size",
]);

const getMeshLabelProperty = (
  map: MaplibreMap,
  layerId: string,
  property: MeshLabelPaintProperty
): unknown =>
  MESH_LABEL_LAYOUT_PROPERTIES.has(property)
    ? map.getLayoutProperty(layerId, property)
    : map.getPaintProperty(layerId, property);

const setMeshLabelProperty = (
  map: MaplibreMap,
  layerId: string,
  property: MeshLabelPaintProperty,
  value: unknown
): void => {
  if (MESH_LABEL_LAYOUT_PROPERTIES.has(property)) {
    map.setLayoutProperty(layerId, property, value);
  } else {
    map.setPaintProperty(layerId, property, value);
  }
};

type SharedSceneHotData = {
  sharedThreeSceneEntries?: WeakMap<MaplibreMap, SharedSceneEntry>;
};

export type SharedThreeSceneLease = {
  layer: SharedThreeSceneLayer;
  setLocationLabelColor: (color: string | null) => void;
  setPointLabelOverlayVisible: (visible: boolean) => void;
  /**
   * Restyle the draped and overlaid labels for a textured mesh: street names
   * take the sun color with a grey halo, water names keep
   * their blue and drop their halo. House numbers are hidden by default.
   */
  setMeshLabelStyle: (enabled: boolean) => void;
  setMapStyleElevationVisibility: (lines: boolean, labels: boolean) => void;
  /**
   * Ask for the map-style presentation later than at acquisition, e.g. once
   * the ground it is painted on exists; false withdraws this lease's request.
   */
  setMapStylePresentation: (enabled: boolean) => void;
  release: () => void;
};

const hotData = import.meta.hot?.data as SharedSceneHotData | undefined;
const entries =
  hotData?.sharedThreeSceneEntries ??
  new WeakMap<MaplibreMap, SharedSceneEntry>();
if (hotData) hotData.sharedThreeSceneEntries = entries;

const isSharedThreeSceneLayer = (
  value: unknown
): value is SharedThreeSceneLayer => {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SharedThreeSceneLayer>;
  return (
    candidate.id === SHARED_SCENE_LAYER_ID &&
    typeof candidate.addRuntime === "function" &&
    typeof candidate.removeRuntime === "function" &&
    typeof candidate.getScene === "function" &&
    typeof candidate.getRenderer === "function"
  );
};

const getMountedSharedThreeSceneLayer = (
  map: MaplibreMap
): SharedThreeSceneLayer | undefined => {
  try {
    const styleLayer = map.getLayer(SHARED_SCENE_LAYER_ID) as
      | { implementation?: unknown }
      | SharedThreeSceneLayer
      | undefined;
    if (isSharedThreeSceneLayer(styleLayer)) return styleLayer;
    return isSharedThreeSceneLayer(styleLayer?.implementation)
      ? styleLayer.implementation
      : undefined;
  } catch {
    return undefined;
  }
};

/** The map's shared layer, if one is mounted. Reading never acquires the layer. */
export const getSharedThreeSceneLayer = (
  map: MaplibreMap
): SharedThreeSceneLayer | undefined =>
  entries.get(map)?.layer ?? getMountedSharedThreeSceneLayer(map);

/**
 * Every runtime the map's shared layer draws, registered as content or not
 * (the shadow simulation's own terrain); empty while there is no layer.
 * Reading never acquires the layer.
 */
export const getSharedThreeSceneLayerRuntimes = (
  map: MaplibreMap
): readonly SharedThreeSceneRuntime[] =>
  getSharedThreeSceneLayer(map)?.getRuntimes?.() ?? [];

const getCachedStyleLayers = (
  map: MaplibreMap,
  entry: SharedSceneEntry,
  layerOrder: readonly string[]
): RuntimeStyleLayer[] => {
  // `getStyle()` serializes every layer including the coverage filters, so
  // the list is reused until the layer list itself changes.
  const orderSignature = layerOrder.join("\n");
  const cached = entry.styleLayersCache;
  if (cached?.orderSignature === orderSignature) return cached.layers;
  try {
    const layers = [
      ...((map.getStyle().layers as RuntimeStyleLayer[] | undefined) ?? []),
    ];
    entry.styleLayersCache = { orderSignature, layers };
    return layers;
  } catch {
    return [];
  }
};

const getMapStylePointLabelLayers = (
  map: MaplibreMap,
  entry: SharedSceneEntry,
  layerOrder: readonly string[]
): RuntimeStyleLayer[] =>
  getCachedStyleLayers(map, entry, layerOrder).filter(
    isMapStylePointLabelLayer
  );

/** Line-placed symbols stay below Three; the mesh drape restyles them in place. */
const getMapStyleLineLabelLayers = (
  map: MaplibreMap,
  entry: SharedSceneEntry,
  layerOrder: readonly string[]
): RuntimeStyleLayer[] =>
  getCachedStyleLayers(map, entry, layerOrder).filter(
    (layer) => layer.type === "symbol" && !isMapStylePointLabelLayer(layer)
  );

const getLayerSignature = (layer: RuntimeStyleLayer): string =>
  `${layer.type}:${String(layer.source)}:${String(
    layer.sourceLayer ?? layer["source-layer"]
  )}`;

const setManagedStyleLayersHidden = (
  map: MaplibreMap,
  layers: RuntimeStyleLayer[],
  savedVisibilities: Map<string, SavedPointLabelVisibility>,
  hidden: boolean | ((layer: RuntimeStyleLayer) => boolean)
): void => {
  const shouldHide = (layer: RuntimeStyleLayer) =>
    typeof hidden === "boolean" ? hidden : hidden(layer);
  for (const [layerId, saved] of savedVisibilities) {
    try {
      const runtimeLayer = map.getLayer(layerId) as
        | RuntimeStyleLayer
        | undefined;
      if (runtimeLayer && shouldHide(runtimeLayer)) continue;
      if (
        runtimeLayer &&
        getLayerSignature(runtimeLayer) === saved.signature &&
        map.getLayoutProperty(layerId, "visibility") === "none"
      ) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          saved.original === undefined ? null : saved.original
        );
      }
      savedVisibilities.delete(layerId);
    } catch {
      // The host may already have disposed or replaced its style.
    }
  }

  const currentIds = new Set(layers.map(({ id }) => id));
  for (const id of savedVisibilities.keys()) {
    if (!currentIds.has(id)) savedVisibilities.delete(id);
  }
  for (const layer of layers) {
    if (!shouldHide(layer)) continue;
    try {
      const signature = getLayerSignature(layer);
      const current = map.getLayoutProperty(layer.id, "visibility");
      const saved = savedVisibilities.get(layer.id);
      if (!saved || saved.signature !== signature) {
        savedVisibilities.set(layer.id, { signature, original: current });
      }
      if (current !== "none") {
        map.setLayoutProperty(layer.id, "visibility", "none");
      }
    } catch {
      // A style rebuild can remove a layer between inspection and update.
    }
  }
};

const getLocationLabelColor = (entry: SharedSceneEntry): string | null => {
  let color: string | null = null;
  for (const requestedColor of entry.locationLabelColorRequests.values()) {
    color = requestedColor;
  }
  return color;
};

/**
 * A textured mesh that supplies the terrain composites the captured style
 * over its own texture; that is the case the mesh label rules exist for.
 */
const hasMeshDrapeProvider = (entry: SharedSceneEntry): boolean => {
  const runtimes = entry.layer.getRuntimes?.() ?? [];
  const providers = runtimes.filter(
    (runtime) => runtime.providesTerrain === true
  );
  return (
    providers.length > 0 &&
    providers.every(
      (runtime) =>
        runtime.mapStyleProjectionBlend === MAP_STYLE_PROJECTION_BLEND.OVERLAY
    )
  );
};

const hasTerrainProvider = (entry: SharedSceneEntry): boolean =>
  (entry.layer.getRuntimes?.() ?? []).some(
    (runtime) => runtime.providesTerrain === true
  );

/**
 * A terrain that wears the map as its own surface (the shadow simulation's)
 * wants the ground layers in that picture; every other scene gets them
 * underneath.
 */
const wearsGroundOnTerrain = (entry: SharedSceneEntry): boolean =>
  (entry.layer.getRuntimes?.() ?? []).some(
    (runtime) =>
      runtime.providesTerrain === true &&
      runtime.mapStyleProjectionBlend !== MAP_STYLE_PROJECTION_BLEND.OVERLAY
  );

/** Keep the ground capture right above the last ground layer, or away. */
const ensureMeshGroundCapture = (
  map: MaplibreMap,
  entry: SharedSceneEntry
): void => {
  const captureLayer = entry.layer.getMeshGroundCaptureLayer?.();
  if (!captureLayer) return;
  const order = map.getLayersOrder();
  const mountedIndex = order.indexOf(MESH_GROUND_CAPTURE_LAYER_ID);
  const groundIds = new Set(
    getCachedStyleLayers(map, entry, order)
      .filter(isMeshGroundLayer)
      .map(({ id }) => id)
  );
  const lastGroundIndex = wearsGroundOnTerrain(entry)
    ? -1
    : order.reduce((last, id, index) => (groundIds.has(id) ? index : last), -1);
  if (lastGroundIndex < 0 || !order.includes(SHARED_SCENE_LAYER_ID)) {
    if (mountedIndex >= 0) map.removeLayer(MESH_GROUND_CAPTURE_LAYER_ID);
    return;
  }
  if (mountedIndex === lastGroundIndex + 1) return;
  const beforeId = order
    .slice(lastGroundIndex + 1)
    .find((id) => id !== MESH_GROUND_CAPTURE_LAYER_ID);
  if (mountedIndex >= 0) map.moveLayer(MESH_GROUND_CAPTURE_LAYER_ID, beforeId);
  else map.addLayer(captureLayer, beforeId);
};

const restoreTerrainFrame = (entry: SharedSceneEntry): void => {
  const patch = entry.terrainFramePatch;
  if (!patch) return;
  if (patch.inherited) {
    delete patch.terrain.getMeshFrameDelta;
  } else {
    patch.terrain.getMeshFrameDelta = patch.original;
  }
  invalidateMapLibreTerrainMeshes(patch.terrain);
  entry.terrainFramePatch = null;
};

/**
 * MapLibre extends every terrain tile with a skirt (`getMeshFrameDelta`).
 * Those skirts end up in the captured style pass as smeared strips at the
 * tile borders once Three draws the actual ground, so they are switched off
 * while a runtime supplies the terrain, with or without the shadow scene.
 */
const suppressTerrainFrame = (
  map: MaplibreMap,
  entry: SharedSceneEntry
): void => {
  if (!hasTerrainProvider(entry)) {
    restoreTerrainFrame(entry);
    return;
  }
  const terrain = (map as unknown as { terrain?: MapLibreTerrainWithFrame })
    .terrain;
  if (!terrain || typeof terrain.getMeshFrameDelta !== "function") {
    restoreTerrainFrame(entry);
    return;
  }
  if (entry.terrainFramePatch?.terrain === terrain) return;
  restoreTerrainFrame(entry);
  entry.terrainFramePatch = {
    terrain,
    inherited: !Object.prototype.hasOwnProperty.call(
      terrain,
      "getMeshFrameDelta"
    ),
    original: terrain.getMeshFrameDelta,
  };
  terrain.getMeshFrameDelta = () => 0;
  // The style may have produced terrain meshes before the shared Three layer
  // mounted. Rebuild those meshes immediately; otherwise their cached skirts
  // remain visible in the framebuffer that is projected onto Three terrain.
  invalidateMapLibreTerrainMeshes(terrain);
};

/** An explicit request (the shadow scene) wins; otherwise the mesh decides. */
const isMeshLabelStyle = (entry: SharedSceneEntry): boolean => {
  let enabled: boolean | null = null;
  for (const requested of entry.meshLabelStyleRequests.values()) {
    enabled = requested;
  }
  return enabled ?? hasMeshDrapeProvider(entry);
};

const restoreMeshDrape = (map: MaplibreMap, entry: SharedSceneEntry): void => {
  for (const [layerId, saved] of entry.savedMeshDrapeVisibilities) {
    try {
      const runtimeLayer = map.getLayer(layerId) as
        | RuntimeStyleLayer
        | undefined;
      if (
        runtimeLayer &&
        getLayerSignature(runtimeLayer) === saved.signature &&
        map.getLayoutProperty(layerId, "visibility") === "none"
      ) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          saved.original === undefined ? null : saved.original
        );
      }
    } catch {
      // The host may already have disposed or replaced its style.
    }
  }
  entry.savedMeshDrapeVisibilities.clear();
  for (const [layerId, saved] of entry.savedContourOpacities) {
    try {
      const runtimeLayer = map.getLayer(layerId) as
        | RuntimeStyleLayer
        | undefined;
      if (
        runtimeLayer &&
        getLayerSignature(runtimeLayer) === saved.signature &&
        map.getPaintProperty(layerId, "line-opacity") ===
          MESH_MAP_STYLE.contourOpacity
      ) {
        map.setPaintProperty(
          layerId,
          "line-opacity",
          saved.original === undefined ? null : saved.original
        );
      }
    } catch {
      // The host may already have disposed or replaced its style.
    }
  }
  entry.savedContourOpacities.clear();
};

/**
 * Keep only the symbol layers and the contour lines in the pass captured
 * below Three. Fills, strokes, rasters and the background would otherwise
 * paint over the mesh texture; contour lines stay at half strength so they
 * lighten the surface instead of covering it. Runs whenever a textured mesh
 * supplies the terrain, with or without the shadow simulation.
 */
const applyMeshDrape = (
  map: MaplibreMap,
  entry: SharedSceneEntry,
  layers: readonly RuntimeStyleLayer[]
): void => {
  const currentIds = new Set(layers.map(({ id }) => id));
  for (const id of entry.savedMeshDrapeVisibilities.keys()) {
    if (!currentIds.has(id)) entry.savedMeshDrapeVisibilities.delete(id);
  }
  for (const id of entry.savedContourOpacities.keys()) {
    if (!currentIds.has(id)) entry.savedContourOpacities.delete(id);
  }
  for (const layer of layers) {
    if (layer.type === "custom" || layer.type === "symbol") continue;
    if (layer.id.startsWith("carma-")) continue;
    try {
      const signature = getLayerSignature(layer);
      if (isMapStyleContourLineLayer(layer)) {
        const current = map.getPaintProperty(layer.id, "line-opacity");
        const saved = entry.savedContourOpacities.get(layer.id);
        if (!saved || saved.signature !== signature) {
          entry.savedContourOpacities.set(layer.id, {
            signature,
            original: current,
          });
        }
        if (current !== MESH_MAP_STYLE.contourOpacity) {
          map.setPaintProperty(
            layer.id,
            "line-opacity",
            MESH_MAP_STYLE.contourOpacity
          );
        }
        continue;
      }
    } catch {
      // A style rebuild can remove a layer between inspection and update.
    }
  }
};

/**
 * Whether the mesh drape owns this layer's text, halo and icon paint: every
 * point label (places, POIs, areas, house numbers, shields), the street names
 * draped below Three, and water names.
 */
/** Expression values come back as fresh arrays; compare by content. */
const isSameMeshLabelValue = (left: unknown, right: unknown): boolean =>
  left === right ||
  (Array.isArray(left) &&
    Array.isArray(right) &&
    JSON.stringify(left) === JSON.stringify(right));

const restoreMeshLabelPaint = (
  map: MaplibreMap,
  saved: Map<string, SavedMeshLabelPaint>
): void => {
  for (const entry of saved.values()) {
    try {
      const runtimeLayer = map.getLayer(entry.layerId) as
        | RuntimeStyleLayer
        | undefined;
      if (
        runtimeLayer &&
        getLayerSignature(runtimeLayer) === entry.signature &&
        isSameMeshLabelValue(
          getMeshLabelProperty(map, entry.layerId, entry.property),
          entry.applied
        )
      ) {
        setMeshLabelProperty(
          map,
          entry.layerId,
          entry.property,
          entry.original === undefined ? null : entry.original
        );
      }
    } catch {
      // The host may already have disposed or replaced its style.
    }
  }
  saved.clear();
};

const applyMeshLabelPaint = (
  map: MaplibreMap,
  layers: readonly RuntimeStyleLayer[],
  saved: Map<string, SavedMeshLabelPaint>,
  textColor: string | null
): void => {
  const wanted = new Map<
    string,
    [RuntimeStyleLayer, MeshLabelPaintProperty, unknown]
  >();
  const authoredProperty = (
    layer: RuntimeStyleLayer,
    property: MeshLabelPaintProperty
  ): unknown => {
    const entry = saved.get(`${layer.id}|${property}`);
    if (entry && entry.signature === getLayerSignature(layer)) {
      return entry.original;
    }
    try {
      return getMeshLabelProperty(map, layer.id, property);
    } catch {
      return undefined;
    }
  };
  for (const layer of layers) {
    for (const [property, value] of getMeshLabelPaint(
      layer,
      textColor,
      authoredProperty
    )) {
      wanted.set(`${layer.id}|${property}`, [layer, property, value]);
    }
  }
  // Hand back paint that is no longer wanted (layer gone, sun color gone).
  const stale = new Map<string, SavedMeshLabelPaint>();
  for (const [key, entry] of saved) {
    if (!wanted.has(key)) {
      stale.set(key, entry);
      saved.delete(key);
    }
  }
  restoreMeshLabelPaint(map, stale);
  for (const [key, [layer, property, value]] of wanted) {
    try {
      const signature = getLayerSignature(layer);
      const current = getMeshLabelProperty(map, layer.id, property);
      let entry = saved.get(key);
      if (
        !entry ||
        entry.signature !== signature ||
        !isSameMeshLabelValue(current, entry.applied)
      ) {
        entry = {
          layerId: layer.id,
          property,
          signature,
          original: current,
          applied: value,
        };
        saved.set(key, entry);
      } else {
        entry.applied = value;
      }
      if (!isSameMeshLabelValue(current, value)) {
        setMeshLabelProperty(map, layer.id, property, value);
      }
    } catch {
      // A style rebuild can remove a layer between inspection and update.
    }
  }
};

const isPointLabelOverlayVisible = (entry: SharedSceneEntry): boolean => {
  let visible = true;
  for (const requestedVisibility of entry.pointLabelOverlayVisibilityRequests.values()) {
    visible = requestedVisibility;
  }
  return visible;
};

const ensureSharedCaptureOrder = (
  map: MaplibreMap,
  layerOrder: readonly string[],
  locationLabelLayers: readonly RuntimeStyleLayer[]
): void => {
  if (!layerOrder.includes(SHARED_SCENE_LAYER_ID)) return;
  const locationLabelIds = locationLabelLayers
    .map(({ id }) => id)
    .filter((id) => layerOrder.includes(id));
  const locationLabelSet = new Set(locationLabelIds);
  const expectedOrder = [
    ...layerOrder.filter(
      (id) => id !== SHARED_SCENE_LAYER_ID && !locationLabelSet.has(id)
    ),
    SHARED_SCENE_LAYER_ID,
    ...locationLabelIds,
  ];
  if (expectedOrder.every((id, index) => layerOrder[index] === id)) return;

  // MapLibre must finish every ground stack before Three captures and clears
  // it. Only point symbols may follow the custom pass, even when hidden. This
  // invariant is independent of label paint/visibility and its maintenance rate.
  map.moveLayer(SHARED_SCENE_LAYER_ID);
  for (const id of locationLabelIds) map.moveLayer(id);
};

const restoreMapStylePresentation = (
  map: MaplibreMap,
  entry: SharedSceneEntry
): void => {
  restoreTerrainFrame(entry);
  restoreMeshDrape(map, entry);
  restoreMeshLabelPaint(map, entry.savedMeshLabelPaint);
  setManagedStyleLayersHidden(
    map,
    [],
    entry.savedPointLabelVisibilities,
    false
  );
};

const ensureSharedLayerOrder = (
  map: MaplibreMap,
  entry: SharedSceneEntry,
  textColor: string | null,
  pointLabelOverlayVisible: boolean
): void => {
  const sceneLayer = entry.layer;
  const savedVisibilities = entry.savedPointLabelVisibilities;
  const layerOrder = map.getLayersOrder();
  const layerIndex = layerOrder.indexOf(SHARED_SCENE_LAYER_ID);
  if (layerIndex < 0) return;

  const locationLabelLayers = getMapStylePointLabelLayers(
    map,
    entry,
    layerOrder
  );
  ensureSharedCaptureOrder(map, layerOrder, locationLabelLayers);
  ensureMeshGroundCapture(map, entry);
  const presentationEnabled = entry.mapStylePresentationRequests.size > 0;
  sceneLayer.setMapStylePresentationEnabled?.(presentationEnabled);
  if (!presentationEnabled) {
    restoreMapStylePresentation(map, entry);
    return;
  }
  suppressTerrainFrame(map, entry);
  const meshLabelStyle = isMeshLabelStyle(entry);
  if (meshLabelStyle) {
    applyMeshDrape(map, entry, getCachedStyleLayers(map, entry, layerOrder));
  } else {
    restoreMeshDrape(map, entry);
  }
  const [showElevationLines, showElevationLabels] = [
    ...entry.elevationVisibilityRequests.values(),
  ].at(-1) ?? [false, false];
  const hiddenByStyle = meshLabelStyle
    ? isMeshMapStyleLayerHidden
    : isTerrainMapStyleLayerHidden;
  setManagedStyleLayersHidden(
    map,
    getCachedStyleLayers(map, entry, layerOrder),
    savedVisibilities,
    (layer) =>
      hiddenByStyle(layer, showElevationLines, showElevationLabels) ||
      (!pointLabelOverlayVisible && isMapStylePointLabelLayer(layer))
  );
  // Point labels (icons and text placed at a point) are left as authored:
  // the presentation only adds light and shadow.
  if (!pointLabelOverlayVisible || !meshLabelStyle) {
    restoreMeshLabelPaint(map, entry.savedMeshLabelPaint);
    return;
  }
  // Only line labels draped onto the mesh (street names along a line) take
  // the mesh paint.
  applyMeshLabelPaint(
    map,
    getMapStyleLineLabelLayers(map, entry, layerOrder).filter(
      isMeshStyledLabelLayer
    ),
    entry.savedMeshLabelPaint,
    textColor
  );
};

const clearLabelMaintenanceTimer = (entry: SharedSceneEntry): void => {
  if (entry.labelMaintenanceTimer === null) return;
  clearTimeout(entry.labelMaintenanceTimer);
  entry.labelMaintenanceTimer = null;
};

const mountSharedLayer = (map: MaplibreMap, entry: SharedSceneEntry): void => {
  if (entry.mountingLayer || getMountedSharedThreeSceneLayer(map)) return;
  entry.mountingLayer = true;
  try {
    map.addLayer(entry.layer);
  } catch {
    // A style replacement or map teardown can race this callback.
  } finally {
    entry.mountingLayer = false;
  }
};

const configureEnsureLayer = (
  map: MaplibreMap,
  entry: SharedSceneEntry
): void => {
  // LAYER LAB (throwaway branch): re-run the drape policy at once
  (map as unknown as { __carmaLabEnsure?: () => void }).__carmaLabEnsure =
    () => {
      entry.styleLayersCache = null;
      entry.ensureLayerNow();
    };
  entry.ensureLayerNow = () => {
    if (entry.disposed) return;
    clearLabelMaintenanceTimer(entry);
    entry.lastLabelMaintenanceMs = Date.now();
    mountSharedLayer(map, entry);
    try {
      ensureSharedLayerOrder(
        map,
        entry,
        getLocationLabelColor(entry),
        isPointLabelOverlayVisible(entry)
      );
    } catch {
      // A style replacement or map teardown can race this callback.
    }
  };
  entry.ensureLayer = (event) => {
    if (entry.disposed) return;
    if (
      (event as { type?: unknown } | undefined)?.type ===
      MAPLIBRE_EVENT.STYLE_LOAD
    ) {
      // A new style carries new layer objects; drop the classification.
      entry.styleLayersCache = null;
      entry.ensureLayerNow();
      return;
    }
    const elapsedMs = Date.now() - entry.lastLabelMaintenanceMs;
    if (elapsedMs >= LABEL_OVERLAY_MAINTENANCE_INTERVAL_MS) {
      entry.ensureLayerNow();
      return;
    }
    // Neither mounting nor capture order can wait: a newly appended ground
    // layer would otherwise redraw native terrain over Three until the timer.
    // Only the expensive label maintenance is rate limited.
    mountSharedLayer(map, entry);
    try {
      const layerOrder = map.getLayersOrder();
      ensureSharedCaptureOrder(
        map,
        layerOrder,
        getMapStylePointLabelLayers(map, entry, layerOrder)
      );
      ensureMeshGroundCapture(map, entry);
    } catch {
      // A style replacement or map teardown can race this callback.
    }
    if (entry.labelMaintenanceTimer !== null) return;
    entry.labelMaintenanceTimer = setTimeout(() => {
      entry.labelMaintenanceTimer = null;
      entry.ensureLayerNow();
    }, LABEL_OVERLAY_MAINTENANCE_INTERVAL_MS - elapsedMs);
  };
};

/**
 * A runtime that registers after the style settled, a mesh added from the
 * layer list for instance, changes the drape policy without any style or idle
 * event following it: the basemap stayed visible under the mesh until the next
 * interaction. A registration notifies without a content change, so that is
 * the case maintained here at once; tile content changes carry bounds and are
 * left to the rate-limited event path.
 */
const subscribeRuntimeChanges = (
  map: MaplibreMap,
  entry: SharedSceneEntry
): (() => void) =>
  subscribeSharedThreeSceneContent(map, (change) => {
    if (change !== undefined || entry.disposed) return;
    entry.ensureLayerNow();
  });

const addEnsureLayerListeners = (
  map: MaplibreMap,
  entry: SharedSceneEntry
): void => {
  map.on(MAPLIBRE_EVENT.STYLE_DATA, entry.ensureLayer);
  map.on(MAPLIBRE_EVENT.STYLE_LOAD, entry.ensureLayer);
  map.on(MAPLIBRE_EVENT.IDLE, entry.ensureLayer);
};

const removeEnsureLayerListeners = (
  map: MaplibreMap,
  entry: SharedSceneEntry
): void => {
  map.off(MAPLIBRE_EVENT.STYLE_DATA, entry.ensureLayer);
  map.off(MAPLIBRE_EVENT.STYLE_LOAD, entry.ensureLayer);
  map.off(MAPLIBRE_EVENT.IDLE, entry.ensureLayer);
};

/**
 * Acquire the one shared Three.js custom layer belonging to a MapLibre map.
 * Consumers contribute runtimes or lights and release their lease on cleanup;
 * the last release removes and disposes the shared renderer and scene.
 * Map-style presentation is opt-in: shadow simulation and MapStyle3d request it.
 */
export const acquireSharedThreeScene = (
  map: MaplibreMap,
  options: { mapStylePresentation?: boolean } = {}
): SharedThreeSceneLease => {
  let entry = entries.get(map);
  if (entry) entry.mountingLayer ??= false;
  if (entry && entry.version !== SHARED_SCENE_ENTRY_VERSION) {
    removeEnsureLayerListeners(map, entry);
    // Versions up to 19 also followed `move` to lift point labels.
    const legacyLift = (entry as { updateLabelLift?: () => void })
      .updateLabelLift;
    if (legacyLift) map.off(MAPLIBRE_EVENT.MOVE, legacyLift);
    if (entry.labelMaintenanceTimer != null) {
      clearTimeout(entry.labelMaintenanceTimer);
    }
    entry.labelMaintenanceTimer = null;
    entry.lastLabelMaintenanceMs = Number.NEGATIVE_INFINITY;
    entry.styleLayersCache = null;
    entry.savedMeshDrapeVisibilities ??= new Map();
    entry.savedContourOpacities ??= new Map();
    entry.terrainFramePatch ??= null;
    restoreTerrainFrame(entry);
    restoreMeshDrape(map, entry);
    restoreMeshLabelPaint(map, entry.savedMeshLabelPaint ?? new Map());
    setManagedStyleLayersHidden(
      map,
      [],
      entry.savedPointLabelVisibilities ?? new Map(),
      false
    );
    entry.version = SHARED_SCENE_ENTRY_VERSION;
    entry.savedPointLabelVisibilities ??= new Map();
    entry.locationLabelColorRequests ??= new Map();
    entry.pointLabelOverlayVisibilityRequests ??= new Map();
    entry.meshLabelStyleRequests ??= new Map();
    entry.mapStylePresentationRequests ??= new Set();
    entry.elevationVisibilityRequests ??= new Map();
    entry.savedMeshLabelPaint ??= new Map();
    configureEnsureLayer(map, entry);
    addEnsureLayerListeners(map, entry);
    entry.unsubscribeContent ??= null;
    entry.unsubscribeContent?.();
    entry.unsubscribeContent = subscribeRuntimeChanges(map, entry);
    entry.ensureLayer();
  }
  if (!entry) {
    // Vite may reload this registry while MapLibre keeps the existing custom
    // layer alive. Reuse that mounted implementation so new runtimes are not
    // attached to a fresh, unmounted Three.js scene.
    const layer =
      getMountedSharedThreeSceneLayer(map) ??
      buildSharedThreeSceneLayer(SHARED_SCENE_LAYER_ID, {
        ambientLightIntensity: 2.5,
      });
    const nextEntry: SharedSceneEntry = {
      version: SHARED_SCENE_ENTRY_VERSION,
      layer,
      references: 0,
      disposed: false,
      mountingLayer: false,
      unsubscribeContent: null,
      styleLayersCache: null,
      labelMaintenanceTimer: null,
      lastLabelMaintenanceMs: Number.NEGATIVE_INFINITY,
      savedPointLabelVisibilities: new Map(),
      locationLabelColorRequests: new Map(),
      pointLabelOverlayVisibilityRequests: new Map(),
      meshLabelStyleRequests: new Map(),
      mapStylePresentationRequests: new Set(),
      elevationVisibilityRequests: new Map(),
      savedMeshLabelPaint: new Map(),
      savedMeshDrapeVisibilities: new Map(),
      savedContourOpacities: new Map(),
      terrainFramePatch: null,
      ensureLayer: () => undefined,
      ensureLayerNow: () => undefined,
    };
    configureEnsureLayer(map, nextEntry);
    entries.set(map, nextEntry);
    addEnsureLayerListeners(map, nextEntry);
    nextEntry.unsubscribeContent = subscribeRuntimeChanges(map, nextEntry);
    nextEntry.ensureLayer();
    entry = nextEntry;
  }

  entry.references += 1;
  const labelColorRequestId = Symbol("location-label-color");
  const labelVisibilityRequestId = Symbol("point-label-overlay-visibility");
  const meshLabelStyleRequestId = Symbol("mesh-label-style");
  if (options.mapStylePresentation) {
    entry.mapStylePresentationRequests.add(meshLabelStyleRequestId);
    entry.ensureLayerNow();
  }
  let released = false;

  return {
    layer: entry.layer,
    setLocationLabelColor(color) {
      const current = entries.get(map);
      if (!current || current !== entry || released) return;
      const existingColor =
        current.locationLabelColorRequests.get(labelColorRequestId);
      if (color === null) {
        if (existingColor === undefined) return;
        current.locationLabelColorRequests.delete(labelColorRequestId);
      } else {
        if (existingColor === color) return;
        current.locationLabelColorRequests.set(labelColorRequestId, color);
      }
      current.ensureLayer();
    },
    setPointLabelOverlayVisible(visible) {
      const current = entries.get(map);
      if (!current || current !== entry || released) return;
      if (
        current.pointLabelOverlayVisibilityRequests.get(
          labelVisibilityRequestId
        ) === visible
      ) {
        return;
      }
      current.pointLabelOverlayVisibilityRequests.set(
        labelVisibilityRequestId,
        visible
      );
      // A user toggle should repaint in place, not after the rate limit.
      current.ensureLayerNow();
    },
    setMapStyleElevationVisibility(lines, labels) {
      const current = entries.get(map);
      if (!current || current !== entry || released) return;
      const previous = current.elevationVisibilityRequests.get(
        meshLabelStyleRequestId
      );
      if (previous?.[0] === lines && previous?.[1] === labels) return;
      current.elevationVisibilityRequests.set(meshLabelStyleRequestId, [
        lines,
        labels,
      ]);
      current.ensureLayerNow();
    },
    setMeshLabelStyle(enabled) {
      const current = entries.get(map);
      if (!current || current !== entry || released) return;
      if (
        current.meshLabelStyleRequests.get(meshLabelStyleRequestId) === enabled
      ) {
        return;
      }
      current.meshLabelStyleRequests.set(meshLabelStyleRequestId, enabled);
      current.ensureLayerNow();
    },
    setMapStylePresentation(enabled) {
      const current = entries.get(map);
      if (!current || current !== entry || released) return;
      if (
        current.mapStylePresentationRequests.has(meshLabelStyleRequestId) ===
        enabled
      ) {
        return;
      }
      if (enabled) {
        current.mapStylePresentationRequests.add(meshLabelStyleRequestId);
      } else {
        current.mapStylePresentationRequests.delete(meshLabelStyleRequestId);
      }
      current.ensureLayerNow();
    },
    release() {
      if (released) return;
      released = true;
      const current = entries.get(map);
      if (!current || current !== entry) return;
      current.locationLabelColorRequests.delete(labelColorRequestId);
      current.pointLabelOverlayVisibilityRequests.delete(
        labelVisibilityRequestId
      );
      current.meshLabelStyleRequests.delete(meshLabelStyleRequestId);
      current.mapStylePresentationRequests.delete(meshLabelStyleRequestId);
      current.elevationVisibilityRequests.delete(meshLabelStyleRequestId);
      current.references -= 1;
      if (current.references > 0) {
        current.ensureLayerNow();
        return;
      }

      current.disposed = true;
      clearLabelMaintenanceTimer(current);
      removeEnsureLayerListeners(map, current);
      try {
        if (getMountedSharedThreeSceneLayer(map) === current.layer) {
          map.removeLayer(current.layer.id);
          if (map.getLayersOrder().includes(MESH_GROUND_CAPTURE_LAYER_ID)) {
            map.removeLayer(MESH_GROUND_CAPTURE_LAYER_ID);
          }
        }
      } catch {
        // The host may already have disposed or replaced its style.
      }
      restoreMapStylePresentation(map, current);
      current.unsubscribeContent?.();
      current.unsubscribeContent = null;
      current.layer.dispose();
      entries.delete(map);
    },
  };
};
