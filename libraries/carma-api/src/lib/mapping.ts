export type MapMode = "2d" | "3d";

export type Position2D = {
  lat: number;
  lng: number;
  zoom: number;
};

export type CameraPosition3D = {
  lon: number;
  lat: number;
  height: number;
  heading: number;
  pitch: number;
  roll: number;
};

export type HomeView = {
  lat: number;
  lng: number;
  zoom?: number;
  /** ground altitude in meters at that position, for the 3d camera */
  altitude?: number;
  /** camera pitch in degrees, 3d only */
  pitch?: number;
  /** camera bearing in degrees, 3d only */
  bearing?: number;
  pitch2D?: number;
  bearing2D?: number;
  tooltip?: string;
  overlayLabel?: string;
  overlayDestination?: string;
};

/**
 * A switchable base map, as returned by `getBackgroundLayers`. `id` is what you
 * pass to `setBackgroundLayer`; `group` is the base-map group it belongs to
 * ("karte" | "luftbild").
 */
export type BackgroundLayerInfo = {
  id: string;
  title: string;
  group: string;
};

/** property values an object must have; compared as trimmed strings */
export type FeatureWhere = Record<string, string | number>;

/** what `mapping2D.selectFeature` is to select */
export type SelectFeatureRequest = {
  lat: number;
  lng: number;
  /**
   * Leaflet scale; the map moves to the point first when given, or when the
   * point is out of view
   */
  zoom?: number;
  /** catalog id of the object's layer; the layer has to be on the map */
  layerId?: string;
  where?: FeatureWhere;
};

/** what `mapping2D.selectFeature` selected */
export type FeatureSelection = {
  /** where the click went */
  clicked: { lat: number; lng: number };
  /** catalog id of the clicked object's layer, when the page could tell */
  layerId: string | null;
  /** the object the info box shows; null when nothing was selected in time */
  selected: {
    header?: string;
    title: string;
    subtitle?: string;
    properties?: Record<string, unknown>;
  } | null;
  /** further entries the info box offers for the same click */
  more: number;
};

/**
 * Carries out `mapping2D.selectFeature`. Registered by the app on its own,
 * apart from the `MapAdapter`: what a selection shows is the app's info box,
 * which only the app can wait for.
 */
export type FeatureSelector2D = (
  request: SelectFeatureRequest
) => Promise<FeatureSelection>;

/**
 * A workflow layer to put on the map: a group carrying the layers it acts on
 * and one tool entry with the addon's definition. `memberIds` name layers
 * already on the map; the host moves them into the group.
 */
export type WorkflowGroupSpec = {
  id: string;
  title: string;
  /** what the group's info view says; a group without one opens no info view */
  description?: string;
  icon?: string;
  memberIds: string[];
  tool: { addon: string; config: unknown };
};

/** what `updateStackEntry` may change on a layer or a group */
export type StackEntryPatch = {
  title?: string;
  visible?: boolean;
  tools?: unknown[];
};

/**
 * Raw injection point. The bridge (in the app layer) provides these closures.
 * Primitive-only on purpose — carma-api never imports leaflet, cesium, redux,
 * or any @carma-* package. Optional methods may be left unimplemented; the
 * facade no-ops and returns a sensible default.
 */
export interface MapAdapter {
  // mode (cross-cutting) ---------------------------------------------------
  getMode: () => MapMode | null;
  setMode: (mode: MapMode) => void;
  setHomeOverride?: (view: HomeView | null) => void;

  // 2d (leaflet) -----------------------------------------------------------
  getPosition2D: () => Position2D | null;
  zoomIn2D?: () => void;
  zoomOut2D?: () => void;
  flyTo2D?: (lat: number, lng: number, zoom?: number) => void;
  fitBounds2D?: (
    minLng: number,
    minLat: number,
    maxLng: number,
    maxLat: number,
    padding?: number
  ) => boolean;
  /** resolves once the running flight is over, at once when there is none */
  whenStill2D?: () => Promise<void>;

  // 3d ---------------------------------------------------------------------
  getCameraPosition3D?: () => CameraPosition3D | null;
  zoomIn3D?: () => void;
  zoomOut3D?: () => void;
  flyTo3D?: (lon: number, lat: number, height?: number) => void;
  /** turn the MapLibre camera around the middle of the current view */
  startOrbit3D?: () => void;
  stopOrbit3D?: () => void;
  isOrbiting3D?: () => boolean;
}

/**
 * The layers and base maps of the page, registered apart from the map: the map
 * is the same in every app, while its layer list is the app's own state. A
 * function left out is one the app cannot carry out; `carma.list` then shows
 * it as not available and the facade answers with its default.
 */
export interface MapLayersAdapter {
  hasLayer?: (id: string) => boolean;
  addLayer?: (id: string) => Promise<boolean>;
  removeLayer?: (id: string) => boolean;
  setLayerVisibility?: (id: string, visible: boolean) => boolean;
  getLayerVisibility?: (id: string) => boolean | null;
  getLayerIDs?: () => string[];
  setBackgroundLayer?: (id: string) => boolean;
  getBackgroundLayers?: () => BackgroundLayerInfo[];
  createWorkflowGroup?: (spec: WorkflowGroupSpec) => boolean;
  updateStackEntry?: (id: string, patch: StackEntryPatch) => boolean;
}

/** Public shape seen by callers of `carma.mapping`. */
export interface MappingFacade {
  getMode: () => MapMode | null;
  setHomeOverride: (view: HomeView | null) => void;
}

/** Public shape seen by callers of `carma.mapping2D`. */
export interface Mapping2DFacade {
  activate: () => void;
  getPosition: () => Position2D | null;
  zoomIn: () => void;
  zoomOut: () => void;
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitBounds: (
    minLng: number,
    minLat: number,
    maxLng: number,
    maxLat: number,
    padding?: number
  ) => boolean;
  /**
   * Resolves once the map stands still, at once when it does already. The
   * flights above only start: a second one right after cuts the first off.
   */
  whenStill: () => Promise<void>;
  hasLayer: (id: string) => boolean;
  addLayer: (id: string) => Promise<boolean>;
  removeLayer: (id: string) => boolean;
  setLayerVisibility: (id: string, visible: boolean) => boolean;
  /** Whether a layer on the map is shown; `null` when it is not on the map. */
  getLayerVisibility: (id: string) => boolean | null;
  getLayerIDs: () => string[];
  setBackgroundLayer: (id: string) => boolean;
  /**
   * List the switchable base maps. Use the returned `id`s with
   * `setBackgroundLayer`. Returns `[]` when no catalog is registered.
   */
  getBackgroundLayers: () => BackgroundLayerInfo[];
  /**
   * Select an object the way a click on it does: highlighted, with the info
   * box. Without `layerId` and `where` the click goes to the point itself;
   * with them, to the matching object nearest to the point, also where other
   * layers are drawn over it. Rejects when nothing in view matches. Resolves
   * `null` when the app registered no selector (`registerFeatureSelector2D`).
   */
  selectFeature: (
    request: SelectFeatureRequest
  ) => Promise<FeatureSelection | null>;
  /**
   * Put a workflow layer on the map: the named members leave the top level
   * and become the group's layers. False when no host handles it.
   */
  createWorkflowGroup: (spec: WorkflowGroupSpec) => boolean;
  /** Change a layer's or a group's title, visibility or tools in place. */
  updateStackEntry: (id: string, patch: StackEntryPatch) => boolean;
}

/** what `mapping3D.setEnabled` left the map in */
export type Map3DState = {
  /** whether the 3D view is on */
  enabled: boolean;
  /**
   * false while the switch is still under way: the view is loading or the
   * camera is still tilting. Happens on a slow network and in a hidden tab,
   * where the map draws nothing.
   */
  ready: boolean;
};

/** Public shape seen by callers of `carma.mapping3D`. */
export interface Mapping3DFacade {
  activate: () => void;
  /** whether the map can show a 3D view here: some routes and devices cannot */
  isSupported: () => boolean;
  isEnabled: () => boolean;
  /**
   * Switches the 3D view on or off and resolves once the switch is over: the
   * view loaded and the camera tilted, or flat again. After a while it gives
   * up waiting and says so with `ready: false`.
   */
  setEnabled: (enabled: boolean) => Promise<Map3DState>;
  /**
   * The camera's eye and view: heading clockwise from north, pitch 0 at the
   * horizon and -90 straight down, height in metres above sea level. `null`
   * while the map is in 2D.
   */
  getCameraPosition: () => CameraPosition3D | null;
  /** one zoom step closer; nothing in 2D */
  zoomIn: () => void;
  /** one zoom step away; nothing in 2D */
  zoomOut: () => void;
  /**
   * Fly the camera's eye to the point at `height` metres above sea level,
   * north up and looking straight down; the current height when left out.
   * Nothing in 2D.
   */
  flyTo: (lon: number, lat: number, height?: number) => void;
  /**
   * Turn the camera around the middle of the current 3D view, keeping pitch
   * and zoom. Does nothing while the map is in 2D. Mouse, touch, wheel or key
   * input on the map, any other camera move and leaving 3D stop it.
   */
  startOrbit: () => void;
  stopOrbit: () => void;
  toggleOrbit: () => void;
  isOrbiting: () => boolean;
}

// Single adapter ref shared across the three mapping facades so the bridge
// only has to register one MapAdapter. Facade identities are stable for the
// lifetime of the module; only this ref mutates when `registerMapping` runs.
const adapterRef: { current: MapAdapter | null } = { current: null };
const getAdapter = (): MapAdapter | null => adapterRef.current;

export const registerMapping = (adapter: MapAdapter | null): void => {
  adapterRef.current = adapter;
};

/** Whether an app has registered its map, i.e. the mapping facades act. */
export const hasMapAdapter = (): boolean => adapterRef.current !== null;

const layersRef: { current: MapLayersAdapter | null } = { current: null };
const getLayers = (): MapLayersAdapter | null => layersRef.current;

export const registerMapLayers = (layers: MapLayersAdapter | null): void => {
  layersRef.current = layers;
};

/** Whether the page has a map and its app carries this layer function out. */
export const hasLayerFunction = (name: keyof MapLayersAdapter): boolean =>
  hasMapAdapter() && layersRef.current?.[name] !== undefined;

const featureSelectorRef: { current: FeatureSelector2D | null } = {
  current: null,
};

export const registerFeatureSelector2D = (
  selector: FeatureSelector2D | null
): void => {
  featureSelectorRef.current = selector;
};

/** Whether `mapping2D.selectFeature` has something to carry it out. */
export const hasFeatureSelector2D = (): boolean =>
  featureSelectorRef.current !== null;

export type MapModeController = Pick<MapAdapter, "getMode" | "setMode"> & {
  /** whether `setMode("3d")` can work here; left out means it can */
  isSupported3D?: () => boolean;
  /**
   * resolves once the map has arrived in `mode`: true when it has, false when
   * it took too long
   */
  whenInMode?: (mode: MapMode) => Promise<boolean>;
};

const modeControllerRef: { current: MapModeController | null } = {
  current: null,
};

/**
 * An app whose 3D view is not Cesium (the geoportal's maplibre 3D mode)
 * answers `getMode` / `activate` here instead of the bridge's adapter.
 */
export const registerMapModeController = (
  controller: MapModeController | null
): void => {
  modeControllerRef.current = controller;
};

const getModeController = (): MapModeController | null =>
  modeControllerRef.current ?? getAdapter();

export const mapping: MappingFacade = {
  getMode: () => getModeController()?.getMode() ?? null,
  setHomeOverride: (view) => getAdapter()?.setHomeOverride?.(view),
};

export const mapping2D: Mapping2DFacade = {
  activate: () => getModeController()?.setMode("2d"),
  getPosition: () => getAdapter()?.getPosition2D() ?? null,
  zoomIn: () => getAdapter()?.zoomIn2D?.(),
  zoomOut: () => getAdapter()?.zoomOut2D?.(),
  flyTo: (lat, lng, zoom) => getAdapter()?.flyTo2D?.(lat, lng, zoom),
  fitBounds: (minLng, minLat, maxLng, maxLat, padding) =>
    getAdapter()?.fitBounds2D?.(minLng, minLat, maxLng, maxLat, padding) ??
    false,
  whenStill: () => getAdapter()?.whenStill2D?.() ?? Promise.resolve(),
  hasLayer: (id) => getLayers()?.hasLayer?.(id) ?? false,
  addLayer: (id) => getLayers()?.addLayer?.(id) ?? Promise.resolve(false),
  removeLayer: (id) => getLayers()?.removeLayer?.(id) ?? false,
  setLayerVisibility: (id, visible) =>
    getLayers()?.setLayerVisibility?.(id, visible) ?? false,
  getLayerVisibility: (id) => getLayers()?.getLayerVisibility?.(id) ?? null,
  getLayerIDs: () => getLayers()?.getLayerIDs?.() ?? [],
  setBackgroundLayer: (id) => getLayers()?.setBackgroundLayer?.(id) ?? false,
  getBackgroundLayers: () => getLayers()?.getBackgroundLayers?.() ?? [],
  selectFeature: (request) =>
    featureSelectorRef.current?.(request) ?? Promise.resolve(null),
  createWorkflowGroup: (spec) =>
    getLayers()?.createWorkflowGroup?.(spec) ?? false,
  updateStackEntry: (id, patch) =>
    getLayers()?.updateStackEntry?.(id, patch) ?? false,
};

const isIn3d = () => getModeController()?.getMode() === "3d";

export const mapping3D: Mapping3DFacade = {
  activate: () => getModeController()?.setMode("3d"),
  isSupported: () =>
    modeControllerRef.current !== null &&
    (modeControllerRef.current.isSupported3D?.() ?? true),
  isEnabled: isIn3d,
  setEnabled: async (enabled) => {
    const mode: MapMode = enabled ? "3d" : "2d";
    const controller = getModeController();
    controller?.setMode(mode);
    const ready = await (modeControllerRef.current?.whenInMode?.(mode) ?? true);
    return { enabled: isIn3d(), ready };
  },
  getCameraPosition: () =>
    isIn3d() ? getAdapter()?.getCameraPosition3D?.() ?? null : null,
  zoomIn: () => {
    if (isIn3d()) getAdapter()?.zoomIn3D?.();
  },
  zoomOut: () => {
    if (isIn3d()) getAdapter()?.zoomOut3D?.();
  },
  flyTo: (lon, lat, height) => {
    if (isIn3d()) getAdapter()?.flyTo3D?.(lon, lat, height);
  },
  startOrbit: () => {
    if (isIn3d()) getAdapter()?.startOrbit3D?.();
  },
  stopOrbit: () => getAdapter()?.stopOrbit3D?.(),
  toggleOrbit: () => {
    const adapter = getAdapter();
    if (adapter?.isOrbiting3D?.()) adapter.stopOrbit3D?.();
    else if (isIn3d()) adapter?.startOrbit3D?.();
  },
  isOrbiting: () => getAdapter()?.isOrbiting3D?.() ?? false,
};
