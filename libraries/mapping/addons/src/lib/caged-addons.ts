import { createElement, type FunctionComponent } from "react";

import type { Map as MapLibreMap } from "maplibre-gl";
import type { Store } from "redux";
import type * as THREE from "three";

import type { carma as carmaApi } from "@carma-api";
import { useFeatureFlags } from "@carma-providers/feature-flag";
import {
  registerTilesetKtx2Loader,
  registerTilesetSourceFormat,
  type TilesetKtx2LoaderSource,
  type TilesetSourcePluginFactory,
} from "@carma-mapping/engines/maplibre";
import type { Positions } from "@carma-mapping/map-controls-layout";

import type { AddonControl } from "./addon-control";

/**
 * Bridge to the addons implemented in the closed-source cage repo.
 *
 * carma is public, cage is private, so cage is absent in any checkout without
 * credentials: forks, external contributors, and CI runs that get no secrets.
 * Importing `@carma-cage/*` directly would make those builds fail to resolve,
 * so the import goes through `import.meta.glob` instead, which yields an empty
 * object when the file is not there rather than erroring.
 *
 * Everything exported here is therefore optional at runtime. `AddonHost`
 * already renders nothing for a registry entry whose `Component` is undefined,
 * so an absent cage degrades to "the addon does nothing" with no extra guards
 * at the call sites.
 *
 * The config types live here, in the open, on purpose: `AddonConfigMap` is part
 * of carma's public surface and has to typecheck without cage present. Only the
 * implementations are caged. `CageIndicatorBadgeConfig` is mirrored in cage's
 * `src/mapping-addons/CageIndicatorBadge.tsx`, `AssistantBridgeConfig` in
 * `src/mapping-addons/AssistantBridge/AssistantBridge.tsx`; each pair is
 * matched structurally.
 */

export type CageIndicatorBadgeConfig = {
  /** Corner the badge is registered in. Default: "bottomleft" */
  position?: Positions;
  /** Sort order within that corner. Default: 100 */
  order?: number;
};

export type AssistantBridgeConfig = {
  /**
   * the MCP server the page connects to (default `http://localhost:3171`);
   * besides this machine the only server `?assistant=` may name
   */
  bridgeUrl?: string;
};

/**
 * What the caged bridge reads of `AddonComponentProps<"assistantBridge">`,
 * plus the route's addons, which `addons/AssistantBridge.tsx` adds. Spelled out
 * here rather than taken from the registry, which imports this file.
 */
export type AssistantBridgeProps = {
  config?: AssistantBridgeConfig;
  carma: typeof carmaApi;
  libreMap: MapLibreMap | null;
  store: Store;
  addons: AddonControl;
};

// FunctionComponent rather than ComponentType: the latter includes
// ComponentClass, whose props are invariant, so a component declaring only
// `config` would not satisfy `ComponentType<AddonComponentProps<K>>` in the
// registry. Function props are contravariant, so the narrower shape is fine.
/**
 * Options for the caged WMS crossfade. Mirrored here rather than imported: the
 * type has to exist in a checkout without cage, same reason as the config types
 * above. Matched structurally against cage's `WmsBlend/createBlendLayer.ts`.
 */
export type BlendLayerOptions = {
  map: MapLibreMap;
  /** base url, everything up to and including `?SERVICE=WMS` */
  wmsUrl: string;
  /** one layer name per time step, in order */
  layers: string[];
  styles: string;
  /** sub-steps between two WMS time steps; the slider counts in these */
  intermediateValuesCount?: number;
  format?: string;
  version?: string;
  transparent?: boolean;
  srs?: string;
  opacity?: number;
  /**
   * Linear factor by which every frame is fetched larger than the viewport,
   * so a pan inside the margin needs no refetch. Default: 1.5
   */
  viewportBuffer?: number;
  beforeId?: string;
  id?: string;
  /**
   * How a frame's image is loaded; a plain `fetch` per frame when left out. A
   * cage from before this option ignores it and fetches as before.
   */
  fetchFrame?: (url: string) => Promise<Blob>;
  onFrameLoaded?: (loaded: number, total: number) => void;
  /**
   * Every cached frame was dropped and the series is being fetched again, which
   * a pan, a zoom or a resize does. Fires before the first new frame is asked
   * for, so a progress readout falls back to zero as the map goes blank.
   */
  onFramesReset?: (total: number) => void;
  onError?: (index: number, error: unknown) => void;
};

/** What the caged layer hands back. Lifecycle out, one position in. */
export type BlendLayerHandle = {
  setPosition: (position: number) => void;
  getMaxPosition: () => number;
  setOpacity: (opacity: number) => void;
  /** hide without teardown; the frame cache keeps following the viewport */
  setVisible: (visible: boolean) => void;
  getLoadedCount: () => number;
  destroy: () => void;
};

/**
 * How a model's u and v components map onto eastward and northward.
 *
 * Which way round they are written depends on the simulation's result file, so
 * it travels with the scenario. The Leaflet rain hazard map carries the same
 * value under the same name, defaulting to `{ u: -1, v: -1 }`.
 */
export type UvCorrection = { u: number; v: number };

/**
 * One row of the animation's per-zoom profile: the alpha every drawn pixel
 * keeps per frame, and how many frames a particle runs before it is reborn
 * elsewhere. Same numbers as the Leaflet rain hazard map's `settingsForZoom`,
 * keyed by MapLibre zoom, which is the Leaflet zoom minus one.
 *
 * The last three shadow the flat `FlowFieldParams` value of the same name at
 * this zoom; a row that leaves one out takes the flat value.
 *
 * `pathFactor` is the one that usually wants a row of its own. The count is
 * `sqrt(ground area) * pathFactor` and the ground behind a screen pixel
 * quarters with every zoom level, so one flat factor halves the particles on
 * the same screen for every level the map goes in. Doubling `pathFactor` per
 * level holds the density where it was; cage interpolates this key in the
 * exponent so that a doubling stays a doubling between rows.
 */
export type FlowFieldZoomProfileEntry = {
  zoom: number;
  fade: number;
  maxAge: number;
  /** particles per square root of the viewport's ground area, at this zoom */
  pathFactor?: number;
  /** screen pixels per second per m/s of flow, at this zoom */
  speed?: number;
  /** stroke width in CSS pixels, at this zoom */
  width?: number;
};

/**
 * Knobs for the caged particle animation. All optional; cage's defaults are
 * the Leaflet app's.
 */
export type FlowFieldParams = {
  /** particles per square root of the viewport's ground area in m². Default 8 */
  pathFactor?: number;
  /** screen pixels per second a particle moves per m/s of flow. Default 36 */
  speed?: number;
  /** stroke width in CSS pixels. Default 1 */
  width?: number;
  /** stroke colour. Default `#326C88` */
  color?: string;
  /** fade and lifetime by zoom, interpolated between rows */
  profile?: FlowFieldZoomProfileEntry[];
};

/**
 * What cage falls back to for the keys a caller leaves out. Mirrored here for
 * the same reason the types are: carma has to know the defaults without cage
 * present, so a panel can show the value that is actually in force and an
 * exported config can leave out what does not differ from it.
 *
 * Matched by hand against cage's `DEFAULT_FLOW_PARAMS`
 * (`FlowFieldParticles/particles.ts`). A cage release that changes them makes
 * this stale, and what goes wrong is cosmetic: the panel shows the wrong
 * starting value until something is touched, and the export keeps a key it
 * could have dropped.
 */
export const FLOW_FIELD_PARAM_DEFAULTS: Required<FlowFieldParams> = {
  pathFactor: 8,
  speed: 36,
  width: 1,
  color: "#326C88",
  profile: [
    { zoom: 16, fade: 0.8, maxAge: 50 },
    { zoom: 17, fade: 0.83, maxAge: 80 },
    { zoom: 18, fade: 0.86, maxAge: 110 },
    { zoom: 19, fade: 0.89, maxAge: 140 },
    { zoom: 20, fade: 0.92, maxAge: 170 },
    { zoom: 21, fade: 0.95, maxAge: 200 },
  ],
};

/**
 * The same for the layer options that are not `params`. `uvCorrection` is
 * cage's `DEFAULT_UV_CORRECTION` (`FlowFieldParticles/raster.ts`), which is
 * what the Leaflet rain hazard map used; the PALM-4U wind field needs
 * `{ u: 1, v: 1 }` instead and says so in its own definition.
 */
export const FLOW_FIELD_OPTION_DEFAULTS = {
  uvCorrection: { u: -1, v: -1 } as UvCorrection,
  minZoom: 16,
  animateWhileMoving: true,
  opacity: 1,
  viewportBuffer: 1.3,
  debounceMs: 250,
  occlusion: true,
  altitudeM: 0,
  levels: 1,
  levelSpacingM: 1,
  renderer: "canvas" as FlowLayerRenderer,
};

/**
 * How the caged particle layer draws: on a 2D canvas over the map, or in the
 * map's 3D frame, where 3D objects in front of a particle hide it.
 */
export type FlowLayerRenderer = "canvas" | "webgl";

/**
 * One frame of the `"webgl"` drawing, for whoever hosts it. `showThrough` is
 * the share of its alpha, 0..1, a particle keeps where something nearer
 * covers it; left out, a covered particle is not drawn. Cage without the
 * argument ignores it.
 */
export type FlowSceneDraw = (
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  showThrough?: number
) => void;

/**
 * A wind field with a vertical part, on several levels above the ground: the
 * particles move through the whole volume and are drawn at the height they
 * are at. Mirrors cage's `FlowVolumeOptions`.
 */
export type FlowVolumeOptions = {
  /** a flow volume file, the format of cage's `flow-volume.ts` */
  url: string;
  /**
   * Colours of the strokes by their height above the ground: 2 to 4 CSS
   * colours, the first at the ground, the last at the top of the volume.
   * Left out, every stroke has `params.color`.
   */
  heightColors?: string[];
  /**
   * The lowest height above the ground a particle is born at and kept at, in
   * metres. Left out, the ground.
   */
  minHeightM?: number;
  /**
   * The same for the highest height. Left out, the top of the volume. The
   * colours stay those of the whole volume whatever range is drawn.
   */
  maxHeightM?: number;
  /**
   * What the colour of a stroke shows: its height above the ground
   * (`heightColors`) or the speed of the wind that moves it (`speedColors`).
   * Left out, the height. A cage older than 0.0.13 knows only the height.
   */
  colorBy?: "height" | "speed";
  /**
   * Colours of the strokes by the wind's speed: 2 to 4 CSS colours, the
   * first at standing air, the last at `maxSpeedMps` and above.
   */
  speedColors?: string[];
  /**
   * The speed of the last of `speedColors`, metres per second. Left out, the
   * speed 98 % of the volume's air stays at or below.
   */
  maxSpeedMps?: number;
};

/** What of a volume a running layer takes, see `FlowLayerHandle.setVolume`. */
export type FlowVolumeTuning = Pick<
  FlowVolumeOptions,
  | "heightColors"
  | "minHeightM"
  | "maxHeightM"
  | "colorBy"
  | "speedColors"
  | "maxSpeedMps"
>;

/**
 * What the volume drawing makes of the current view. Mirrors cage's
 * `FlowVolumeState`.
 */
export type FlowVolumeState = {
  /** height of the volume above the ground, metres */
  topM: number;
  /** particles the view is drawn with */
  particles: number;
  /** particles the view asks for; more than `particles` when the limit cut it */
  wantedParticles: number;
  maxParticles: number;
  /** the fastest wind in the volume, metres per second; absent before cage 0.0.13 */
  maxSpeedMps?: number;
  /** the speed 98 % of the volume's air stays at or below, metres per second */
  typicalSpeedMps?: number;
};

/** What a picked volume is, see `pickVolumeAt`. Mirrors cage's `FlowVolumeInfo`. */
export type FlowVolumeInfo = {
  /** height of the volume above the ground, metres */
  topM: number;
  /** the fastest wind in the volume, metres per second */
  maxSpeedMps: number;
  /** the speed 98 % of the volume's air stays at or below, metres per second */
  typicalSpeedMps: number;
};

/**
 * Options for the caged flow-field animation. Mirrored rather than imported,
 * same reason as the types above. Matched structurally against cage's
 * `FlowFieldParticles/createFlowLayer.ts`.
 */
export type FlowLayerOptions = {
  map: MapLibreMap;
  /**
   * rasterfari base, e.g. `https://rain-rasterfari-wuppertal.cismet.de`. Left
   * out, only `preload` is drawn and nothing is fetched per view.
   */
  service?: string;
  /** scenario folder, the rain hazard map config's `animation` value */
  scenario: string;
  layerPostfix?: string;
  uvCorrection?: UvCorrection;
  /**
   * MapLibre zoom at or above which the animation runs; below it nothing is
   * fetched or drawn. Default 16, which is the Leaflet app's zoom 17.
   */
  minZoom?: number;
  /**
   * Whether the particles keep running while the map pans, zooms or tilts.
   * Default true; false pauses them at `movestart` and brings them back once
   * the map has settled, the Leaflet behaviour.
   */
  animateWhileMoving?: boolean;
  /** linear factor by which the fetched box exceeds the viewport */
  viewportBuffer?: number;
  /** quiet time after a map move before a request goes out */
  debounceMs?: number;
  params?: FlowFieldParams;
  /** class name of the overlay canvas */
  id?: string;
  /**
   * Whether 3D objects on the map hide the particles behind them. Default
   * true; costs one depth readback per settled view and needs WebGL2, without
   * which it is off whatever this says.
   */
  occlusion?: boolean;
  /**
   * Only with `renderer: "webgl"`: height of the particles above the terrain,
   * in metres. Default 0, on the ground. The canvas draws on the ground, and
   * cage without the option ignores it.
   */
  altitudeM?: number;
  /**
   * Only with `renderer: "webgl"`: how many times the field is drawn, one
   * above the other, the lowest at `altitudeM` and each next one
   * `levelSpacingM` metres higher. Default 1 for both. The copies show the
   * same particles of the same field, not a field of their own per height.
   */
  levels?: number;
  levelSpacingM?: number;
  /**
   * `"canvas"`, the default, or `"webgl"`: the particles in the map's 3D
   * frame, at `altitudeM` above the terrain and hidden by what is in front of
   * them. Cage without the option draws the canvas.
   */
  renderer?: FlowLayerRenderer;
  /**
   * Only with `renderer: "webgl"`: the host draws the particles from inside
   * its own 3D frame. Called once with the draw function, returns what takes
   * it off again. Left out, cage adds a custom layer of its own.
   */
  attach?: (draw: FlowSceneDraw) => () => void;
  /** the zoom gate opened or closed */
  onActiveChange?: (active: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
  onRasterLoaded?: (info: {
    width: number;
    height: number;
    /** share of cells carrying data, 0..1 */
    coverage: number;
  }) => void;
  onError?: (error: unknown) => void;
  /** only with `volume`: the particle count of a view, each time it is tuned */
  onVolumeState?: (state: FlowVolumeState) => void;
  /**
   * How the u/v rasters are loaded; a plain `fetch` per request when left
   * out. A cage from before this option ignores it and fetches as before.
   */
  fetchBuffer?: (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>;
  /**
   * A fixed u/v pair for an area, loaded once instead of per view. A cage from
   * before this option ignores it and fetches per view.
   */
  preload?: { u: string; v: string };
  /**
   * The wind as a volume instead of one level. With it the other data
   * options (`service`, `scenario`, `preload`, `altitudeM`, `levels`) only
   * say what is drawn where the volume cannot be: by a cage from before this
   * option, which ignores it, and on a map without WebGL2.
   */
  volume?: FlowVolumeOptions;
};

/** What the caged particle layer hands back. */
export type FlowLayerHandle = {
  setVisible: (visible: boolean) => void;
  setOpacity: (opacity: number) => void;
  setParams: (params: FlowFieldParams) => void;
  /**
   * Height above the ground on a running layer, in metres. Only the `"webgl"`
   * drawing has it; the canvas has no height.
   */
  setAltitudeM?: (altitudeM: number) => void;
  /** `levels` and `levelSpacingM` on a running layer; `"webgl"` only. */
  setLevels?: (levels: number, levelSpacingM: number) => void;
  /**
   * A volume's colours and height range on a running layer. All three keys
   * are replaced; new colours restart nothing, a new range does.
   */
  setVolume?: (next: FlowVolumeTuning) => void;
  /**
   * The volume's height and speeds when a point of the map's container (CSS
   * pixels) is on its box (a wall, the top, or the ground inside it), running
   * or not, else null. Volume drawing
   * only; absent before cage 0.0.14.
   */
  pickVolumeAt?: (point: { x: number; y: number }) => FlowVolumeInfo | null;
  /**
   * Zoom to the volume: the whole box in view, from the current bearing and
   * tilt. Volume drawing only.
   */
  zoomToVolume?: () => void;
  /** Draw the volume's box as selected (blue edges). Volume drawing only. */
  setVolumeSelected?: (selected: boolean) => void;
  isActive: () => boolean;
  getStats: () => {
    count: number;
    meanSpeed: number;
    maxSpeed: number;
  } | null;
  destroy: () => void;
};

/**
 * The ripple simulation behind the rippling flood water and the runoff
 * water's waves. Mirrors cage's `RunoffWater/ripple-sim.ts`.
 */
export type RippleSim = {
  /** red: height in metres; sample it with `uv = (local - origin) / size` */
  readonly texture: () => THREE.Texture;
  /** with `motion`: flow and shift, sampled as `texture`; null without */
  readonly motionTexture: () => THREE.Texture | null;
  /** scene-local metres of the field's (u = 0, v = 0) corner: x, z */
  readonly origin: THREE.Vector2;
  readonly sizeMeters: number;
  /** a drop at scene-local metres; applied with the next `advance` */
  drop: (
    x: number,
    z: number,
    radiusMeters: number,
    strengthMeters: number
  ) => void;
  /** keeps the point inside the field's middle, shifting it if needed */
  follow: (x: number, z: number, margin?: number) => void;
  /** 0 to 1: how thick the water is; short waves die out first */
  setViscosity: (viscosity: number) => void;
  /** a fixed point the waves run around */
  setObstacle: (x: number, z: number, radiusMeters: number) => void;
  clearObstacle: () => void;
  /** the water runs under the waves; null: still water */
  setCurrent: (
    current: {
      texture: THREE.Texture;
      origin: THREE.Vector2;
      sizeMeters: THREE.Vector2;
    } | null
  ) => void;
  /** in running water: how high a pole piles the water up, m per (m/s)^2 */
  setObstacleWake: (metersPerSpeed2: number) => void;
  /** runs the pending drops, shifts and the steps that `seconds` call for */
  advance: (renderer: THREE.WebGLRenderer, seconds: number) => void;
  /** whether waves are still under way, so frames are worth drawing */
  isActive: () => boolean;
  dispose: () => void;
};

/**
 * Texels per side of the ripple field. Mirrors cage's `RIPPLE_RESOLUTION`;
 * the flood water's shader needs it only when cage provides the simulation.
 */
export const RIPPLE_RESOLUTION_FALLBACK = 1024;

/**
 * The runoff water's knobs, by name. Cage owns the keys and their defaults
 * (`RunoffWater/runoff-water-tuning.ts`); carma only keeps what was set and
 * hands it back, so the values stay opaque here.
 */
export type RunoffWaterParams = Record<string, number | string | boolean>;

/** The engine functions the caged runoff water draws through. */
export type RunoffWaterEngine = {
  acquireSharedThreeScene: (map: MapLibreMap) => unknown;
  getMapPlaneHeight: (map: MapLibreMap) => number;
  hasStandaloneTerrain: (map: MapLibreMap) => boolean;
};

/**
 * Options for the caged 3D runoff water. Matched structurally against cage's
 * `RunoffWater/runoff-water-layer.ts`.
 */
export type RunoffWaterOptions = {
  map: MapLibreMap;
  /** carma's `acquireSharedThreeScene`, `getMapPlaneHeight`, `hasStandaloneTerrain` */
  engine: RunoffWaterEngine;
  /** rasterfari base, e.g. `https://rain-rasterfari-wuppertal.cismet.de` */
  service: string;
  /** scenario folder, e.g. `"90mm/"` */
  scenario: string;
  uvCorrection?: UvCorrection;
  /** MapLibre zoom below which nothing is loaded or drawn */
  minZoom?: number;
  /** the look; what is left out takes cage's default */
  params?: Partial<RunoffWaterParams>;
  onLoadingChange?: (loading: boolean) => void;
  onError?: (error: unknown) => void;
};

export type RunoffWaterHandle = {
  /** changes one knob of the look while the water runs */
  setParam: (key: string, value: number | string | boolean) => void;
  /** the query's staff gauge stands here (lng, lat), or nowhere */
  setPole: (lngLat: [number, number] | null) => void;
  destroy: () => void;
};

/** What the tuning panel reads and changes. */
export type RunoffWaterTuningControl = {
  setParam: (key: string, value: number | string | boolean) => void;
  getParams: () => Partial<RunoffWaterParams>;
};

export type RunoffWaterTuningPanelProps = {
  control: RunoffWaterTuningControl;
  /** where the panel's language is kept; the app prefixes it with its key */
  languageStorageKey: string;
};

type CagedMappingAddons = {
  CageIndicatorBadge?: FunctionComponent<{ config?: CageIndicatorBadgeConfig }>;
  AssistantBridge?: FunctionComponent<AssistantBridgeProps>;
  createBlendLayer?: (options: BlendLayerOptions) => BlendLayerHandle;
  createFlowLayer?: (options: FlowLayerOptions) => FlowLayerHandle;
  /**
   * Reader for I3S scene layers (cage `I3sReader/i3s-tiles-plugin.ts`), matched
   * structurally against the engine's plugin factory.
   */
  createI3sTilesPlugin?: TilesetSourcePluginFactory;
  /**
   * Shared KTX2 / Basis transcoder for tile textures (cage
   * `Ktx2Textures/ktx2-texture-loader.ts`), matched structurally against the
   * engine's loader source.
   */
  acquireKtx2TextureLoader?: TilesetKtx2LoaderSource;
  createRippleSim?: (options?: { motion?: boolean }) => RippleSim;
  RIPPLE_RESOLUTION?: number;
  createRunoffWater?: (options: RunoffWaterOptions) => RunoffWaterHandle;
  RunoffWaterTuningPanel?: FunctionComponent<RunoffWaterTuningPanelProps>;
};

// Exact path rather than a wildcard: this is a single known entry point, and an
// eager glob of one file keeps the absent case to an empty record.
const modules = import.meta.glob<CagedMappingAddons>(
  "../../../../../cage/cage-submodule/src/mapping-addons/index.ts",
  { eager: true }
);

const caged: CagedMappingAddons = Object.values(modules)[0] ?? {};

/**
 * Feature flag that makes a checkout *with* cage behave like one without it.
 *
 * The fallbacks are the half of this bridge nobody sees while developing, since
 * a developer with credentials always has cage linked in. The flag is how they
 * get looked at without unlinking the submodule and restarting the dev server.
 * The host app decides the url alias; the geoportal's is `#/...?ff=nocage`.
 *
 * A build genuinely without cage ignores the flag: everything below is already
 * undefined there, so switching it on changes nothing.
 */
export const NO_CAGE_FLAG = "featureFlagNoCage";

/** Whether this session is pretending cage is absent. */
export const useCageDisabled = (): boolean =>
  Boolean(useFeatureFlags()[NO_CAGE_FLAG]);

const cagedIndicatorBadge = caged.CageIndicatorBadge;

/**
 * The badge saying cage is linked in. Undefined without cage, and it renders
 * nothing while the flag pretends cage is absent, so the flag is visible on
 * screen rather than only in what the addons do.
 */
const CageIndicatorBadgeWithFlag: FunctionComponent<{
  config?: CageIndicatorBadgeConfig;
}> = (props) => {
  const disabled = useCageDisabled();
  return disabled || !cagedIndicatorBadge
    ? null
    : createElement(cagedIndicatorBadge, props);
};

export const CageIndicatorBadge: CagedMappingAddons["CageIndicatorBadge"] =
  cagedIndicatorBadge ? CageIndicatorBadgeWithFlag : undefined;

/** The bridge as cage exports it; mounted by `addons/AssistantBridge.tsx`. */
export const cagedAssistantBridge = caged.AssistantBridge;

/**
 * Smooth crossfade between WMS time steps. Undefined without cage, and the
 * `timeSlider` addon then falls back to a plain tiled WMS layer that snaps to
 * whole steps, so the absence costs the interpolation and nothing else.
 *
 * Prefer `useCreateBlendLayer` in a component: it is this value with the
 * no-cage flag applied.
 */
export const createBlendLayer = caged.createBlendLayer;

/** `createBlendLayer`, or undefined while the no-cage flag is on. */
export const useCreateBlendLayer = (): typeof createBlendLayer =>
  useCageDisabled() ? undefined : createBlendLayer;

/**
 * The flow-field particle animation over a Starkregen velocity field.
 * Undefined without cage, and unlike the crossfade there is no fallback: the
 * `flowField` addon then mounts nothing and the map simply has no animation.
 *
 * Prefer `useCreateFlowLayer` in a component.
 */
export const createFlowLayer = caged.createFlowLayer;

/** `createFlowLayer`, or undefined while the no-cage flag is on. */
export const useCreateFlowLayer = (): typeof createFlowLayer =>
  useCageDisabled() ? undefined : createFlowLayer;

/**
 * Styles may declare a tileset with `format: "i3s"` (an ArcGIS scene layer,
 * e.g. the statewide NRW 3D mesh). The engine reads it only through a
 * registered reader, and the reader is caged: without cage such a tileset is
 * simply not mounted. Registered at module load, so the no-cage flag (a hook)
 * does not reach it; the flag leaves the NRW mesh on.
 */
if (caged.createI3sTilesPlugin)
  registerTilesetSourceFormat("i3s", caged.createI3sTilesPlugin);

/**
 * Tilesets with KTX2 textures (glTF `KHR_texture_basisu`, also the I3S `ktx2`
 * texture format) need a Basis transcoder, and that is caged as well: without
 * cage, or with a cage from before KTX2 support, such tiles do not load and
 * the I3S reader keeps to JPEG. Registered at module load like the reader.
 */
registerTilesetKtx2Loader(caged.acquireKtx2TextureLoader);

/**
 * The ripple simulation of the rippling flood water. Undefined without cage;
 * the flood water then lies still, with its sky and colour but no waves.
 */
export const createRippleSim = caged.createRippleSim;

/** Texels per side of the ripple field cage simulates. */
export const RIPPLE_RESOLUTION =
  caged.RIPPLE_RESOLUTION ?? RIPPLE_RESOLUTION_FALLBACK;

/**
 * The moving runoff water of the rain hazard maps in 3D, with its floating
 * debris. Undefined without cage; the map then keeps the particle animation
 * in 3D as well.
 *
 * Prefer `useCreateRunoffWater` in a component.
 */
export const createRunoffWater = caged.createRunoffWater;

/** `createRunoffWater`, or undefined while the no-cage flag is on. */
export const useCreateRunoffWater = (): typeof createRunoffWater =>
  useCageDisabled() ? undefined : createRunoffWater;

/** The runoff water's tuning panel (the apps' debug flag). Undefined without cage. */
export const RunoffWaterTuningPanel = caged.RunoffWaterTuningPanel;

/** Whether the caged implementations were compiled into this build. */
export const isCagedAvailable = Boolean(cagedIndicatorBadge);

/** The same, with the no-cage flag applied: what an addon should branch on. */
export const useIsCagedAvailable = (): boolean => {
  // read first: `isCagedAvailable && !useCageDisabled()` would short-circuit
  // the hook away in a build without cage
  const disabled = useCageDisabled();
  return isCagedAvailable && !disabled;
};
