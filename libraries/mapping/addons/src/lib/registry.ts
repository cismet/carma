import type { ComponentType } from "react";
import type { Map as LeafletMap } from "leaflet";
import type maplibregl from "maplibre-gl";
import type { Store } from "redux";

import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";

import { carma } from "@carma-api";
import {
  ensureTemporal,
  isAvailable,
  type Availability,
  type AvailabilityContext,
} from "@carma-commons/utils";
import type {
  GazDataAdditionalModeConfig,
  GazDataSourceConfig,
} from "@carma-mapping/fuzzy-search";
import type { LayerStackEntry } from "@carma-mapping/layers";

import { lazyAddon } from "./lazy-addon";

import { MapBasics } from "../addons/MapBasics";
import { MapStyle3d, type MapStyle3dConfig } from "../addons/MapStyle3d";
import { AddonManager, type AddonManagerConfig } from "../addons/AddonManager";
import { Attribution, type AttributionConfig } from "../addons/Attribution";
import type { AddonOverridesState } from "./addon-overrides";
import { ADDON_MAP_VIEW, type AddonMapView } from "./addon-map-views";
import {
  CameraRestriction,
  type CameraRestrictionConfig,
} from "../addons/CameraRestriction";
import { FreeCamera, type FreeCameraConfig } from "../addons/FreeCamera";
import type {
  AnnotationControlConfig,
  AnnotationOverlayConfig,
  AnnotationState,
} from "../addons/Annotation";
import type { FeatureNavigationModeState } from "../addons/FeatureKeyboardNav";
import { featureKeyboardNavTrigger } from "../addons/feature-keyboard-nav/trigger";
import type { FeatureKeyboardNavConfig } from "../addons/feature-keyboard-nav/types";
import { GazetteerMode } from "../addons/GazetteerMode";
import {
  HighlightFromFilter,
  type HighlightFromFilterConfig,
} from "../addons/HighlightFromFilter";
import { GazetteerSource } from "../addons/GazetteerSource";
import { HomeOverride, type HomeOverrideConfig } from "../addons/HomeOverride";
import type {
  InfoBoxImageState,
  InfoBoxZoomImageConfig,
} from "../addons/InfoBoxZoomImage";
import type {
  NearestFeatureApothekenConfig,
  NearestFeatureBahnhoefeConfig,
  NearestFeatureKrankenhaeuserConfig,
  NearestFeatureCategoryState,
  NearestFeatureConfig,
} from "../addons/NearestFeature";
import type {
  OriginLocationState,
  OriginSearchConfig,
} from "../addons/OriginSearch";
import type { MapRelayConfig, MapRelayState } from "../addons/MapRelay";
import type { OutletConfig } from "../addons/outlet/Outlet";
import type { RelayFollowerConfig } from "../addons/RelayFollower";
import type { ShowScenesConfig } from "../addons/ShowScenes";
import type { RouteModePickerConfig } from "../addons/RouteModePicker";
import type {
  ActiveRouteState,
  RouteModeState,
  RouteNavigationState,
  RoutingConfig,
} from "../addons/Routing";
import type {
  HighlightModeState,
  VectorHighlightConfig,
  VectorHighlightControlConfig,
  VectorHighlightDebugPanelConfig,
} from "../addons/VectorHighlight";
import { LibreTerrain, type LibreTerrainConfig } from "../addons/LibreTerrain";
import type {
  ShadowDateState,
  ShadowSimulationConfig,
  ShadowSimulationState,
} from "../addons/ShadowSimulation";
import type {
  Measurement3dConfig,
  Measurement3dState,
} from "../addons/Measurement3d";
import type {
  ShadowTextureConfig,
  ShadowTextureState,
} from "../addons/ShadowTexture";
import type {
  ModelCollectionConfig,
  ModelCollectionState,
} from "../addons/ModelCollection";
import type { TiltedModelsConfig } from "../addons/TiltedModels";
import {
  LocationSimulator,
  type LocationSimulationState,
  type LocationSimulatorConfig,
} from "../addons/LocationSimulator";
import {
  RouteScenarios,
  type RouteScenariosConfig,
} from "../addons/RouteScenarios";
import { RouteToPoint, type RouteToPointConfig } from "../addons/RouteToPoint";
import {
  LayerVisibility,
  layerVisibilityTrigger,
  type LayerVisibilityConfig,
} from "../addons/LayerVisibility";
import type { VisibleFeatureStatsPanelConfig } from "../addons/VisibleFeatureStatsPanel";
import type {
  VisibleFeatureStatsSourceConfig,
  VisibleFeatureStatsState,
} from "../addons/VisibleFeatureStatsSource";
import type { TimeSliderConfig, TimeSliderState } from "../addons/TimeSlider";
import type { FlowFieldConfig, FlowFieldState } from "../addons/FlowField";
import type {
  VehicleAnimationConfig,
  VehicleAnimationState,
} from "../addons/VehicleAnimation";
import type {
  FloodSimulationConfig,
  FloodState,
} from "../addons/FloodSimulation";
import type {
  TrafficAnimationConfig,
  TrafficAnimationState,
} from "../addons/TrafficAnimation";
import type {
  SpotHighlightsConfig,
  SpotHighlightsState,
} from "../addons/SpotHighlights";
import type {
  ObliqueViewerConfig,
  ObliqueViewerState,
} from "../addons/ObliqueViewer";
import type {
  SitePlanGeorefConfig,
  SitePlanSelection,
} from "../addons/SitePlanGeoref";
import {
  zoomToExtentTrigger,
  type ZoomToExtentConfig,
} from "../addons/ZoomToExtent";
import type { CameraOrbitConfig } from "../addons/CameraOrbit";
import type {
  TiltShiftConfig,
  TiltShiftControlConfig,
  TiltShiftState,
} from "../addons/TiltShift";
import type { AlwaysOnTopConfig } from "../addons/AlwaysOnTop";
import type { SwitchOnConfig } from "../addons/SwitchOn";
import type { ConditionalLayerConfig } from "../addons/ConditionalLayer";
import { AssistantBridge } from "../addons/AssistantBridge";
import {
  CageIndicatorBadge,
  type AssistantBridgeConfig,
  type CageIndicatorBadgeConfig,
} from "./caged-addons";
import type { CompareArenaConfig } from "../addons/comparing/CompareArena";
import type { CompareSpyglassConfig } from "../addons/comparing/CompareSpyglass";
import type { CompareSwipeConfig } from "../addons/comparing/CompareSwipe";
import type { ComparingControlConfig } from "../addons/comparing/ComparingControl";
import type {
  CompareDefinition,
  CompareState,
} from "../addons/comparing/comparing-actions";
import type { CompareLayerEntry } from "../addons/comparing/comparing-layers";
import { comparingWorkflow } from "../addons/comparing/comparing-workflow";
import type { AddonWorkflowSpec, WorkflowActivityState } from "./workflow";

export type AddonConfigMap = {
  /** the map in the carma API; every host mounts it, see `MapBasics` */
  map: Record<string, never>;
  addonManager: AddonManagerConfig;
  /** credits on the libre map, read from the visible sources' `attribution` */
  attribution: AttributionConfig;
  cameraRestriction: CameraRestrictionConfig;
  freeCamera: FreeCameraConfig;
  comparingControl: ComparingControlConfig;
  /**
   * A comparison as a workflow layer: declared on a group, with the
   * definition as its config. See `lib/workflow.ts`.
   */
  comparing: CompareDefinition;
  compareSwipe: CompareSwipeConfig;
  compareArena: CompareArenaConfig;
  compareSpyglass: CompareSpyglassConfig;
  annotationOverlay: AnnotationOverlayConfig;
  annotationControl: AnnotationControlConfig;
  gazetteerSource: GazDataSourceConfig;
  gazetteerMode: GazDataAdditionalModeConfig;
  highlightFromFilter: HighlightFromFilterConfig;
  homeOverride: HomeOverrideConfig;
  nearestFeature: NearestFeatureConfig;
  nearestFeatureApotheken: NearestFeatureApothekenConfig;
  nearestFeatureBahnhoefe: NearestFeatureBahnhoefeConfig;
  nearestFeatureKrankenhaeuser: NearestFeatureKrankenhaeuserConfig;
  originSearch: OriginSearchConfig;
  routeModePicker: RouteModePickerConfig;
  routing: RoutingConfig;
  /** dev only; never declare it on a shipped route (and it no-ops outside a dev build) */
  locationSimulator: LocationSimulatorConfig;
  /** dev only; fixed routes to test the navigation on (no-op outside a dev build) */
  routeScenarios: RouteScenariosConfig;
  /** a long press on the map offers a route from the user's position to that point */
  routeToPoint: RouteToPointConfig;
  vectorHighlight: VectorHighlightConfig;
  vectorHighlightControl: VectorHighlightControlConfig;
  /** dev only; never declare it on a shipped route */
  vectorHighlightDebug: VectorHighlightDebugPanelConfig;
  layerVisibility: LayerVisibilityConfig;
  libreTerrain: LibreTerrainConfig;
  mapStyle3d: MapStyle3dConfig;
  shadowSimulation: ShadowSimulationConfig;
  /**
   * 3D measurements on the MapLibre map through the shared Three.js scene;
   * available while a mesh or tileset is drawn there.
   */
  measurement3d: Measurement3dConfig;
  shadowTexture: ShadowTextureConfig;
  modelCollection: ModelCollectionConfig;
  /**
   * The 3D model an object layer's feature declares (`carmaConf3D.model`) in
   * place of its footprint while the MapLibre map is tilted. MapLibre only;
   * it never frees the camera itself.
   */
  tiltedModels: TiltedModelsConfig;
  infoBoxZoomImage: InfoBoxZoomImageConfig;
  /**
   * Follows a show through the relay while the url names one with
   * `?relay=<CODE>`; headless, see `MapRelay`.
   */
  mapRelay: MapRelayConfig;
  outlet: OutletConfig;
  /**
   * The plain geoportal following a show through `mapRelay`: the presenter's
   * layers, a flight per scene, its own view and selection sent back.
   */
  relayFollower: RelayFollowerConfig;
  /**
   * Saves the map as scenes of a projection mapping show and publishes the
   * list for the remote on the phone; see `apps/shared/pm-remote`.
   */
  showScenes: ShowScenesConfig;
  /**
   * Highlight spots as a layer: placed with "+" and a click, sized with the
   * wheel. A pm-show scene with the layer publishes them as its highlights.
   */
  spotHighlights: SpotHighlightsConfig;
  visibleFeatureStatsSource: VisibleFeatureStatsSourceConfig;
  visibleFeatureStatsPanel: VisibleFeatureStatsPanelConfig;
  /** WMS time-series transport; the interpolation behind it is caged */
  timeSlider: TimeSliderConfig;
  /**
   * Flow-field particle animation over a Starkregen velocity field. Entirely
   * caged: without cage the addon mounts nothing and there is no fallback.
   */
  flowField: FlowFieldConfig;
  /**
   * A vehicle running along a route read from GeoJSON. Plain MapLibre: a
   * rectangle walking an arc-length parameter, with no caged part.
   */
  vehicleAnimation: VehicleAnimationConfig;
  /**
   * A plane of water at an adjustable level over a raster DEM, drawn with
   * three.js. Open, no cage involved.
   */
  floodSimulation: FloodSimulationConfig;
  /**
   * Cars, buses and trucks on a road network, by day and by night, launched
   * by a layer; see `TrafficAnimation`. The traffic values are invented.
   */
  trafficAnimation: TrafficAnimationConfig;
  /**
   * The Schrägluftbild viewer on the MapLibre map: the oblique image nearest
   * the map centre, its footprint, and a preview aligned with the camera.
   * Open, no cage involved.
   */
  obliqueViewer: ObliqueViewerConfig;
  /**
   * A scanned site plan dropped on the map: a dialog to mark the part that is
   * to be georeferenced. Flat map only, the oblique viewer takes the drops in 3D.
   */
  sitePlanGeoref: SitePlanGeorefConfig;
  zoomToExtent: ZoomToExtentConfig;
  /** turns the MapLibre camera around the middle of the current view */
  cameraOrbit: CameraOrbitConfig;
  /**
   * Tilt-shift ("miniature") look: blurred bands above and below a sharp
   * strip, screen space only, 3D view only. On while mounted, so switched
   * like any addon; tuned only with `?ff=debug`.
   */
  tiltShift: TiltShiftConfig;
  /** the button that switches the `tiltShift` addon on and off */
  tiltShiftControl: TiltShiftControlConfig;
  /**
   * Declared on a layer to keep it above the others; the host does the
   * stacking, so there is nothing to mount.
   */
  alwaysOnTop: AlwaysOnTopConfig;
  /**
   * Declared on a layer to light its features up one wavefront at a time when
   * the layer reaches the map. No trigger and no panel: the host runs it, which
   * is what lets it work on a board with no UI at all.
   */
  switchOn: SwitchOnConfig;
  /**
   * Declared on a layer to draw it only where the url asks for it (a hash
   * parameter, the route); the host leaves it off the map otherwise, so there
   * is nothing to mount.
   */
  conditionalLayer: ConditionalLayerConfig;
  /** implemented in cage; renders nothing when cage is absent */
  cageIndicatorBadge: CageIndicatorBadgeConfig;
  /**
   * Lets an AI work on the open page while the url asks for it with
   * `?assistant`; headless, implemented in cage, see `AssistantBridge`.
   */
  assistantBridge: AssistantBridgeConfig;
  /**
   * The page's measurements as API functions (`measurements.*`); headless, see
   * `MeasurementsApi`.
   */
  measurementsApi: Record<string, never>;
  /**
   * Layers made on the spot as API functions (`dataLayers.*`); headless, see
   * `DataLayersApi`.
   */
  dataLayersApi: Record<string, never>;
  featureKeyboardNav: FeatureKeyboardNavConfig;
};

export type AddonKind = keyof AddonConfigMap;

/**
 * The channels addons share within one route. A channel is not a kind: several
 * kinds may read one channel, and the name says what the value *is*, not who
 * produces it.
 */
export type AddonStateMap = {
  /** what is on screen, grouped and counted; see `VisibleFeatureStatsSource` */
  visibleFeatureStats: VisibleFeatureStatsState;
  /**
   * the categories the "In der Nähe" mode offers, one entry per category addon
   * the route declared; see `NearestFeature/categoryChannel.ts`. Several addons
   * write this one channel, each merging its own key in.
   */
  nearestFeatureCategories: NearestFeatureCategoryState;
  /**
   * where the user starts from, and who currently wants that input on screen;
   * see `OriginSearch/originChannel.ts`. The "wohin?" of the app's own search
   * has its counterpart here, so "In der Nähe" and, later, a routing UI read
   * one starting point rather than each keeping their own.
   */
  originLocation: OriginLocationState;
  /**
   * the show the page follows through the relay: what each writer said,
   * resolved for the page's targets, and how to write the page's own session;
   * null while the url names no show. See `MapRelay`.
   */
  mapRelay: MapRelayState | null;
  /**
   * how the user travels, and who currently wants the picker on screen; see
   * `Routing/routeModeChannel.ts`. The "womit?" next to the origin's "von
   * wo?": "In der Nähe" ranks by it, a routing UI will route by it, and the
   * `routeModePicker` addon is what writes it.
   */
  routeMode: RouteModeState;
  /**
   * the route the user is looking at; see `Routing/routeChannel.ts`. "In der
   * Nähe" publishes the route of the picked hit; anything that produces a
   * route later writes this same channel. Nothing moves the camera on it.
   */
  activeRoute: ActiveRouteState;
  /**
   * the offer to go along that route, and whether the camera is on it; see
   * `Routing`. Read by the host app's info box, which renders the button, and
   * by `cameraRestriction`, which lets the map turn while navigating.
   */
  routeNavigation: RouteNavigationState;
  /**
   * the pretend device, while `locationSimulator` stands in for the real one:
   * whether it is going along the route, and the calls that put it somewhere
   * on the route or hold it there; see `LocationSimulator/simulationChannel.ts`.
   * Read by the routing's ribbon, which offers the slider only while this is
   * there.
   */
  locationSimulation: LocationSimulationState;
  /** whether the highlighting mode is running; see `VectorHighlight` */
  highlightMode: HighlightModeState;
  /** whether the sketch layer owns the pointer; see `AnnotationOverlay` */
  annotationMode: AnnotationState;
  /**
   * the spot layer's working copy of its row: the spots, the dimming and
   * whether they are being edited; see `SpotHighlights`. Read by the row hook
   * and the ribbon, which sit in the host's tree rather than in the addon's.
   */
  spotHighlights: SpotHighlightsState;
  /** whether the comparison is running; see `ComparingControl` */
  compareState: CompareState;
  /** the assignable layer blocks, with the titles the layer bar shows */
  compareLayers: CompareLayerEntry[];
  /**
   * the running WMS time series: its steps, the position the slider sits on and
   * the transport; see `TimeSlider`. Read by the layer-bar row and the ribbon,
   * which sit in the host's tree rather than in the addon's.
   */
  timeSeries: TimeSliderState;
  /**
   * the running flow-field animation: which scenario, whether the map is above
   * its zoom gate, and whether a velocity field is loading; see `FlowField`.
   * Read by the layer-bar row, which sits in the host's tree rather than in the
   * addon's.
   */
  flowField: FlowFieldState;
  /**
   * the running vehicle animation: which route, whether it is still loading
   * and whether the vehicle is held; see `VehicleAnimation`. Read by the
   * layer-bar row, which sits in the host's tree rather than in the addon's.
   */
  vehicleAnimation: VehicleAnimationState;
  /**
   * the flood on the map: its terrain, the water level and the slider's
   * bounds; see `FloodSimulation`. Read by the layer-bar row and the panel,
   * which sit in the host's tree rather than in the addon's.
   */
  floodSimulation: FloodState;
  /**
   * the running traffic: the moment it shows as an offset from now, how dark
   * it is and how many vehicles are out; see `TrafficAnimation`. Written by
   * the panel or, on the projection window, by the remote.
   */
  trafficAnimation: TrafficAnimationState;
  /**
   * the running oblique viewer: whether it is on, the selected image, the
   * sector the camera looks into, the siblings, the preview; see
   * `ObliqueViewer`. Read by the layer-bar row and the ribbon, which sit in
   * the host's tree, and written back by them for the user's choices.
   */
  obliqueViewer: ObliqueViewerState;
  /**
   * the site plan on the map, null once it is removed; see `SitePlanGeoref`.
   * Read and written by the layer-bar row and the ribbon as well.
   */
  sitePlanGeoref: SitePlanSelection | null;
  /**
   * whether arrow-key navigation is running and whether its candidate set is
   * complete; see `FeatureKeyboardNav`
   */
  featureNavigationMode: FeatureNavigationModeState;
  /**
   * image the info box shows instead of the feature photo at the current zoom;
   * see `InfoBoxZoomImage`. Consumed by the host app's info box, not by an addon.
   */
  infoBoxImage: InfoBoxImageState;
  /**
   * which addons the user switched on or off; see `AddonManager`, which also
   * persists them per route. Read by `AddonHost` rather than by a sibling
   * addon, which is why it has no consumer among the registry's `requires`.
   */
  addonOverrides: AddonOverridesState;
  /** rendering and animation state shared by the shadow controls */
  shadowSimulation: ShadowSimulationState;
  /** the running 3D measurement tool: on/off, availability, ribbon, count */
  measurement3d: Measurement3dState;
  /** selected civil date and time, separate for future shared-time sync */
  shadowDate: ShadowDateState;
  shadowTexture: ShadowTextureState;
  modelCollection: ModelCollectionState;
  /**
   * the miniature look: on or off, whether the addon is mounted, the strip and
   * the blur; see `TiltShift`. Read by the layer-bar row and the ribbon, which
   * sit in the host's tree rather than in the addon's.
   */
  tiltShift: TiltShiftState;
  /**
   * which workflow groups run and which are paused, keyed by group id; see
   * `WorkflowGroupHost`. Read by the layer buttons and by the mode rows,
   * which step aside while a group of their kind runs.
   */
  workflowActivity: WorkflowActivityState;
};

export type AddonStateKey = keyof AddonStateMap;

/**
 * A full declaration written with the original `kind` key. Kinds whose config
 * is entirely optional may be declared as `{ kind }` alone, so a route that
 * just wants the addon's defaults does not have to pass an empty config
 * object.
 *
 * `availability` restricts where the addon is mounted, with the same options
 * as a route's availability. Only the object forms can carry it: an addon that
 * is to be gated is written as `{ addon, availability }` even when it needs no
 * config.
 *
 * `mapViews` limits the addon to the flat map or the 3D view (`["3d"]`).
 * Unlike `availability` it is checked on every render: the host unmounts the
 * addon when the view leaves the list and mounts it again when the view comes
 * back. The addon's shared state survives that, it lives in the provider.
 */
export type AddonWithKind = {
  // `Partial<C> extends C` holds exactly when every field of C is optional
  [K in AddonKind]: Partial<AddonConfigMap[K]> extends AddonConfigMap[K]
    ? {
        kind: K;
        config?: AddonConfigMap[K];
        availability?: Availability;
        mapViews?: readonly AddonMapView[];
      }
    : {
        kind: K;
        config: AddonConfigMap[K];
        availability?: Availability;
        mapViews?: readonly AddonMapView[];
      };
}[AddonKind];

/**
 * The same declaration written with `addon` instead of `kind`. Both keys name
 * the addon and mean exactly the same thing; `addon` says at the call site
 * what the string is, where `kind` only says that it discriminates. Prefer it
 * in new declarations.
 */
export type AddonWithName = {
  [K in AddonKind]: Partial<AddonConfigMap[K]> extends AddonConfigMap[K]
    ? {
        addon: K;
        config?: AddonConfigMap[K];
        availability?: Availability;
        mapViews?: readonly AddonMapView[];
      }
    : {
        addon: K;
        config: AddonConfigMap[K];
        availability?: Availability;
        mapViews?: readonly AddonMapView[];
      };
}[AddonKind];

/**
 * A full declaration: the addon plus its config, named either way. The two
 * forms are interchangeable, and `normalizeAddonEntries` folds `addon` into
 * `kind` so everything downstream sees one shape.
 */
export type Addon = AddonWithKind | AddonWithName;

/**
 * Kinds that may be declared as a bare string. Same condition as the optional
 * `config` in `Addon`: a kind whose config is required still has to be written
 * as `{ kind, config }`, so the shorthand can never drop a needed config.
 */
export type BareAddonKind = {
  [K in AddonKind]: Partial<AddonConfigMap[K]> extends AddonConfigMap[K]
    ? K
    : never;
}[AddonKind];

/**
 * How an addon is declared: the bare name (`"cameraRestriction"`) for the
 * addon's own defaults, or the object form written as `{ addon, config }` or
 * `{ kind, config }`.
 */
export type AddonEntry = BareAddonKind | Addon;

export type ResolvedAddon = {
  [K in AddonKind]: {
    kind: K;
    config?: AddonConfigMap[K];
    mapViews?: readonly AddonMapView[];
  };
}[AddonKind];

/** whether an object entry names its addon with `addon` rather than `kind` */
const isNamedAddon = (entry: Addon): entry is AddonWithName => "addon" in entry;

/** the addon an entry names, whichever of the three forms it was written in */
export const getAddonKind = (entry: AddonEntry): AddonKind =>
  typeof entry === "string"
    ? entry
    : isNamedAddon(entry)
    ? entry.addon
    : entry.kind;

/** Every entry as `{ kind, config }`, so no consumer sees the `addon` spelling. */
export const normalizeAddonEntries = (
  entries?: readonly AddonEntry[]
): ResolvedAddon[] =>
  (entries ?? []).map((entry) => {
    if (typeof entry === "string") return { kind: entry } as ResolvedAddon;
    if (isNamedAddon(entry)) {
      const { addon, ...rest } = entry;
      return { kind: addon, ...rest } as ResolvedAddon;
    }
    return entry;
  });

/** the entries reachable in the given context; a bare kind is always kept */
export const filterAddonsByAvailability = (
  entries: readonly AddonEntry[] | undefined,
  context: AvailabilityContext
): AddonEntry[] =>
  (entries ?? []).filter(
    (entry) =>
      typeof entry === "string" || isAvailable(entry.availability, context)
  );

/**
 * Kinds that read or change the geoportal's Redux state. An app without a
 * store does not mount them, and their switch is locked there.
 */
export type StoreAddonKind =
  | "assistantBridge"
  | "comparingControl"
  | "dataLayersApi"
  | "measurementsApi"
  | "relayFollower"
  | "shadowTexture"
  | "visibleFeatureStatsSource";

export type AddonComponentProps<K extends AddonKind = AddonKind> = {
  config?: AddonConfigMap[K];
  carma: typeof carma;
  leafletMap: LeafletMap | null;
  libreMap: maplibregl.Map | null;
  /** the app's Redux store; certain only for a kind of `StoreAddonKind` */
  store: K extends StoreAddonKind ? Store : Store | undefined;
  target: LayerStackEntry | null;
};

export const ADDON_TARGET_PLACEMENT = {
  SECONDARY_VIEW: "secondary-view",
} as const;

export type AddonTargetPlacement =
  (typeof ADDON_TARGET_PLACEMENT)[keyof typeof ADDON_TARGET_PLACEMENT];

export type AddonContext<K extends AddonKind = AddonKind> = {
  config?: AddonConfigMap[K];
  target: LayerStackEntry | null;
};

/** What a trigger's `onClick` gets, so an action can reach the app. */
export type AddonActionContext<K extends AddonKind = AddonKind> =
  AddonContext<K> & { carma: typeof carma };

/**
 * Opt in to a trigger inside the target's layer button: an icon the layer
 * button renders next to its title. Declaring this also decides where the
 * addon is mounted: entries with a `trigger` are rendered into the interaction
 * view while their trigger is active, entries without one are mounted by
 * `AddonHost`. Where the UI of those may land is `ADDON-UI.md`: a `<Control>`
 * holds the control-column button, settings go into the interaction view.
 */
export type AddonTrigger<K extends AddonKind = AddonKind> = {
  icon: IconDefinition;
  label: (ctx: AddonContext<K>) => string;
  badge?: (ctx: AddonContext<K>) => number;
  isApplicable?: (ctx: AddonContext<K>) => boolean;
  onClick?: (ctx: AddonActionContext<K>) => void;
};

export type AddonRegistryEntry<K extends AddonKind = AddonKind> = {
  Component?: ComponentType<AddonComponentProps<K>>;
  trigger?: AddonTrigger<K>;
  /**
   * The kind is declared on a layer rather than on a route, and the host reads
   * it off the layer instead of mounting anything. Like a trigger, it keeps the
   * kind out of the route-wide addon switching.
   */
  perTarget?: boolean;
  /** Render this target-bound component inside the host's secondary view. */
  targetPlacement?: AddonTargetPlacement;
  /**
   * The views the kind belongs to when its entry names none, which is always
   * the case for a kind switched on without a declaration (addon manager,
   * a button, the assistant). An entry's own `mapViews` wins.
   */
  mapViews?: readonly AddonMapView[];
  /**
   * The kind can be captured into a workflow layer: a group carrying the
   * kind's config as its definition, bound to the engine by
   * `WorkflowGroupHost`. Like a trigger, it keeps the kind out of the
   * route-wide addon switching. See `lib/workflow.ts`.
   */
  workflow?: AddonWorkflowSpec<AddonConfigMap[K], Partial<AddonStateMap>>;
  /** state channels this addon writes (headless producers declare these) */
  provides?: readonly AddonStateKey[];
  /**
   * state channels this addon reads. `AddonProvider` warns in dev when a
   * route configures a consumer without any producer covering its channel,
   * so the mistake surfaces instead of an empty panel.
   */
  requires?: readonly AddonStateKey[];
  /**
   * An AI must not switch this kind, on no route; the addon panel is not
   * affected. For kinds that decide what the AI itself can do.
   */
  blockAgents?: boolean;
  /** the kind works on the app's Redux state, see `StoreAddonKind` */
  needsStore?: boolean;
  /**
   * `AddonHost` mounts the kind on every page, declared or not, and nobody can
   * switch it off. For what a page cannot do without.
   */
  alwaysOn?: boolean;
};

/** kind -> entry lookup used by the hosts */
export const addonRegistry: {
  [K in AddonKind]: AddonRegistryEntry<K> &
    // the flag and the type cannot drift apart
    (K extends StoreAddonKind ? { needsStore: true } : { needsStore?: never });
} = {
  map: { Component: MapBasics, alwaysOn: true },
  addonManager: {
    Component: AddonManager,
    provides: ["addonOverrides"],
    blockAgents: true,
  },
  attribution: { Component: Attribution },
  cameraRestriction: { Component: CameraRestriction },
  freeCamera: { Component: FreeCamera },
  comparingControl: {
    Component: lazyAddon(() =>
      import("../addons/comparing/ComparingControl").then(
        (m) => m.ComparingControl
      )
    ),
    provides: ["compareState", "compareLayers"],
    needsStore: true,
  },
  compareSwipe: {
    Component: lazyAddon(() =>
      import("../addons/comparing/CompareSwipe").then((m) => m.CompareSwipe)
    ),
    requires: ["compareState"],
  },
  compareArena: {
    Component: lazyAddon(() =>
      import("../addons/comparing/CompareArena").then((m) => m.CompareArena)
    ),
    requires: ["compareState"],
  },
  compareSpyglass: {
    Component: lazyAddon(() =>
      import("../addons/comparing/CompareSpyglass").then(
        (m) => m.CompareSpyglass
      )
    ),
    requires: ["compareState"],
  },
  // no trigger and no panel: a saved comparison is a layer the user cannot
  // edit for now, its button opens the info view like any layer's
  comparing: { workflow: comparingWorkflow },
  annotationOverlay: {
    Component: lazyAddon(() =>
      import("../addons/Annotation").then((m) => m.AnnotationOverlay)
    ),
    provides: ["annotationMode"],
  },
  annotationControl: {
    Component: lazyAddon(() =>
      import("../addons/Annotation").then((m) => m.AnnotationControl)
    ),
    requires: ["annotationMode"],
  },
  gazetteerSource: { Component: GazetteerSource },
  // no channel: it sets the map's filter presentation directly
  highlightFromFilter: { Component: HighlightFromFilter },
  mapRelay: {
    Component: lazyAddon(() =>
      import("../addons/MapRelay").then((m) => m.MapRelay)
    ),
    provides: ["mapRelay"],
  },
  outlet: {
    Component: lazyAddon(() =>
      import("../addons/outlet/Outlet").then((m) => m.OutletAddon)
    ),
    requires: ["mapRelay"],
  },
  relayFollower: {
    Component: lazyAddon(() =>
      import("../addons/RelayFollower").then((m) => m.RelayFollower)
    ),
    requires: ["mapRelay"],
    needsStore: true,
  },
  showScenes: {
    Component: lazyAddon(() =>
      import("../addons/ShowScenes").then((m) => m.ShowScenes)
    ),
  },
  spotHighlights: {
    Component: lazyAddon(() =>
      import("../addons/SpotHighlights").then((m) => m.SpotHighlights)
    ),
    provides: ["spotHighlights"],
  },
  gazetteerMode: { Component: GazetteerMode },
  homeOverride: { Component: HomeOverride },
  nearestFeature: {
    // it writes `originLocation` and `routeMode` (its requests for the input
    // and the picker) and reads both, but does not require them: without
    // `originSearch` the channel stays empty and the configured origin is
    // used, without `routeModePicker` everything is by car
    Component: lazyAddon(() =>
      import("../addons/NearestFeature").then((m) => m.NearestFeature)
    ),
    requires: ["nearestFeatureCategories"],
    provides: ["activeRoute"],
  },
  nearestFeatureApotheken: {
    Component: lazyAddon(() =>
      import("../addons/NearestFeature").then((m) => m.NearestFeatureApotheken)
    ),
    provides: ["nearestFeatureCategories"],
  },
  nearestFeatureBahnhoefe: {
    Component: lazyAddon(() =>
      import("../addons/NearestFeature").then((m) => m.NearestFeatureBahnhoefe)
    ),
    provides: ["nearestFeatureCategories"],
  },
  nearestFeatureKrankenhaeuser: {
    Component: lazyAddon(() =>
      import("../addons/NearestFeature").then(
        (m) => m.NearestFeatureKrankenhaeuser
      )
    ),
    provides: ["nearestFeatureCategories"],
  },
  originSearch: {
    Component: lazyAddon(() =>
      import("../addons/OriginSearch").then((m) => m.OriginSearch)
    ),
    provides: ["originLocation"],
  },
  routeModePicker: {
    Component: lazyAddon(() =>
      import("../addons/RouteModePicker").then((m) => m.RouteModePicker)
    ),
    provides: ["routeMode"],
  },
  routing: {
    Component: lazyAddon(() =>
      import("../addons/Routing").then((m) => m.Routing)
    ),
    requires: ["activeRoute"],
    provides: ["routeNavigation"],
  },
  // reads `routeNavigation` when it is there, to drive along the route being
  // driven (a reroute included); without it it only stands at its position
  locationSimulator: {
    Component: LocationSimulator,
    provides: ["locationSimulation"],
  },
  // writes `routeMode` and puts the pretend user at the start through
  // `locationSimulation` when that is there; starts the navigation through
  // `routeNavigation`, without which it only shows the route
  routeScenarios: {
    Component: RouteScenarios,
    provides: ["activeRoute"],
  },
  routeToPoint: {
    Component: RouteToPoint,
    provides: ["activeRoute"],
  },
  vectorHighlight: {
    Component: lazyAddon(() =>
      import("../addons/VectorHighlight").then((m) => m.VectorHighlight)
    ),
    provides: ["highlightMode"],
  },
  vectorHighlightControl: {
    Component: lazyAddon(() =>
      import("../addons/VectorHighlight").then((m) => m.VectorHighlightControl)
    ),
    requires: ["highlightMode"],
  },
  vectorHighlightDebug: {
    Component: lazyAddon(() =>
      import("../addons/VectorHighlight").then(
        (m) => m.VectorHighlightDebugPanel
      )
    ),
    requires: ["highlightMode"],
  },
  layerVisibility: {
    Component: LayerVisibility,
    trigger: layerVisibilityTrigger,
  },
  libreTerrain: { Component: LibreTerrain },
  mapStyle3d: { Component: MapStyle3d },
  measurement3d: {
    Component: lazyAddon(() =>
      import("../addons/Measurement3d").then((m) => m.Measurement3d)
    ),
    provides: ["measurement3d"],
  },
  shadowSimulation: {
    Component: lazyAddon(() =>
      ensureTemporal()
        .then(() => import("../addons/ShadowSimulation"))
        .then((m) => m.ShadowSimulation)
    ),
    targetPlacement: ADDON_TARGET_PLACEMENT.SECONDARY_VIEW,
    provides: ["shadowSimulation", "shadowDate"],
  },
  shadowTexture: {
    Component: lazyAddon(() =>
      ensureTemporal()
        .then(() => import("../addons/ShadowTexture"))
        .then((m) => m.ShadowTexture)
    ),
    targetPlacement: ADDON_TARGET_PLACEMENT.SECONDARY_VIEW,
    provides: [
      "shadowSimulation",
      "shadowDate",
      "shadowTexture",
      "modelCollection",
    ],
    needsStore: true,
  },
  modelCollection: {
    Component: lazyAddon(() =>
      import("../addons/ModelCollection").then((m) => m.ModelCollection)
    ),
    targetPlacement: ADDON_TARGET_PLACEMENT.SECONDARY_VIEW,
    provides: ["modelCollection"],
  },
  tiltedModels: {
    Component: lazyAddon(() =>
      import("../addons/TiltedModels").then((m) => m.TiltedModels)
    ),
  },
  infoBoxZoomImage: {
    Component: lazyAddon(() =>
      import("../addons/InfoBoxZoomImage").then((m) => m.InfoBoxZoomImage)
    ),
    provides: ["infoBoxImage"],
  },
  visibleFeatureStatsSource: {
    Component: lazyAddon(() =>
      import("../addons/VisibleFeatureStatsSource").then(
        (m) => m.VisibleFeatureStatsSource
      )
    ),
    provides: ["visibleFeatureStats"],
    needsStore: true,
  },
  visibleFeatureStatsPanel: {
    Component: lazyAddon(() =>
      import("../addons/VisibleFeatureStatsPanel").then(
        (m) => m.VisibleFeatureStatsPanel
      )
    ),
    requires: ["visibleFeatureStats"],
  },
  timeSlider: {
    Component: lazyAddon(() =>
      import("../addons/TimeSlider").then((m) => m.TimeSlider)
    ),
    provides: ["timeSeries"],
  },
  flowField: {
    Component: lazyAddon(() =>
      import("../addons/FlowField").then((m) => m.FlowField)
    ),
    provides: ["flowField"],
  },
  vehicleAnimation: {
    Component: lazyAddon(() =>
      import("../addons/VehicleAnimation").then((m) => m.VehicleAnimation)
    ),
    provides: ["vehicleAnimation"],
  },
  floodSimulation: {
    Component: lazyAddon(() =>
      import("../addons/FloodSimulation").then((m) => m.FloodSimulation)
    ),
    provides: ["floodSimulation"],
  },
  trafficAnimation: {
    Component: lazyAddon(() =>
      import("../addons/TrafficAnimation").then((m) => m.TrafficAnimation)
    ),
    provides: ["trafficAnimation"],
  },
  obliqueViewer: {
    Component: lazyAddon(() =>
      import("../addons/ObliqueViewer").then((m) => m.ObliqueViewer)
    ),
    provides: ["obliqueViewer"],
  },
  sitePlanGeoref: {
    Component: lazyAddon(() =>
      import("../addons/SitePlanGeoref").then((m) => m.SitePlanGeoref)
    ),
    provides: ["sitePlanGeoref"],
    mapViews: [ADDON_MAP_VIEW.FLAT],
  },
  zoomToExtent: { trigger: zoomToExtentTrigger },
  cameraOrbit: {
    Component: lazyAddon(() =>
      import("../addons/CameraOrbit").then((m) => m.CameraOrbit)
    ),
  },
  // the look is on while it is mounted, and only the 3D view is tilted
  tiltShift: {
    Component: lazyAddon(() =>
      import("../addons/TiltShift").then((m) => m.TiltShift)
    ),
    provides: ["tiltShift"],
    mapViews: [ADDON_MAP_VIEW.THREE_D],
  },
  tiltShiftControl: {
    Component: lazyAddon(() =>
      import("../addons/TiltShift").then((m) => m.TiltShiftControl)
    ),
    mapViews: [ADDON_MAP_VIEW.THREE_D],
  },
  alwaysOnTop: { perTarget: true },
  switchOn: { perTarget: true },
  conditionalLayer: { perTarget: true },
  // Component is undefined when cage is absent; AddonHost renders nothing then.
  cageIndicatorBadge: { Component: CageIndicatorBadge },
  assistantBridge: {
    Component: AssistantBridge,
    blockAgents: true,
    needsStore: true,
  },
  measurementsApi: {
    Component: lazyAddon(() =>
      import("../addons/MeasurementsApi").then((m) => m.MeasurementsApi)
    ),
    needsStore: true,
  },
  dataLayersApi: {
    Component: lazyAddon(() =>
      import("../addons/DataLayersApi").then((m) => m.DataLayersApi)
    ),
    needsStore: true,
  },
  // one kind, three deployment shapes: `AddonHost` mounts it from a route's
  // addon list and it draws its own control, while the trigger puts it on a
  // workflow group's or a single layer's button
  featureKeyboardNav: {
    Component: lazyAddon(() =>
      import("../addons/FeatureKeyboardNav").then((m) => m.FeatureKeyboardNav)
    ),
    trigger: featureKeyboardNavTrigger,
    provides: ["featureNavigationMode"],
  },
};

export const ALWAYS_ON_KINDS: readonly AddonKind[] = (
  Object.keys(addonRegistry) as AddonKind[]
).filter((kind) => addonRegistry[kind].alwaysOn);

/** whether the kind can run here: some need the app's Redux store */
export const canRunKind = (kind: AddonKind, hasStore: boolean): boolean =>
  hasStore || !addonRegistry[kind].needsStore;

const isKnownKind = (kind: string): kind is AddonKind =>
  Object.prototype.hasOwnProperty.call(addonRegistry, kind);

/**
 * Resolve an entry's trigger against its target, or `undefined` when the kind
 * has no trigger or is not applicable to this target. Keeps the per-kind
 * generics contained; callers see plain values.
 */
export const resolveAddonTrigger = (
  addon: ResolvedAddon,
  target: LayerStackEntry | null
):
  | {
      icon: IconDefinition;
      label: string;
      badge: number;
      onClick?: () => void;
    }
  | undefined => {
  const trigger = addonRegistry[addon.kind].trigger as
    | AddonTrigger<AddonKind>
    | undefined;
  if (!trigger) {
    return undefined;
  }
  const ctx: AddonContext<AddonKind> = { config: addon.config, target };
  if (trigger.isApplicable?.(ctx) === false) {
    return undefined;
  }
  const { onClick } = trigger;
  return {
    icon: trigger.icon,
    label: trigger.label(ctx),
    badge: trigger.badge?.(ctx) ?? 0,
    ...(onClick ? { onClick: () => onClick({ ...ctx, carma }) } : {}),
  };
};

/** Drop entries whose kind is not registered, so unknown kinds are inert. */
export const resolveAddonEntries = (
  entries?: readonly AddonEntry[]
): ResolvedAddon[] =>
  normalizeAddonEntries(entries).filter((entry) => isKnownKind(entry.kind));
