export { AddonHost } from "./lib/AddonHost";
export {
  ADDON_MAP_VIEW,
  isAddonInMapView,
  type AddonMapView,
} from "./lib/addon-map-views";
export {
  ADDON_CAMERA_RESTRICTION_PRIORITY,
  setAddonCameraRestriction,
} from "./lib/camera-restriction-overrides";
export {
  useLibre3dToggle,
  type Libre3dToggleState,
} from "./lib/use-libre-3d-toggle";
export { ShadowTextureHeaderControls } from "./addons/ShadowTexture";
export { useShadowTextureWorkflow } from "./addons/ShadowTexture/use-shadow-texture-workflow";
export {
  createShadowTextureLayer,
  resolveShadowTextureAddon,
  SHADOW_TEXTURE_LAYER_ID,
} from "./addons/ShadowTexture/shadow-texture-layer";
export {
  createInitialDzbPrmModelState,
  loadDzbPrmCollection,
} from "./addons/ModelCollection/dzb-prm-collection";
export {
  loadDzbPrmLayer,
  MODEL_COLLECTION_LAYER_ID,
} from "./addons/ModelCollection/dzb-prm-layer";
export { useModelCollectionLayerButton } from "./addons/ModelCollection/use-model-collection-layer-button";
export type { ModelCollectionLayerBridge } from "./addons/ModelCollection/use-model-collection-layer-button";
export { ADDON_API, addonApiFunctions } from "./lib/addon-api";
export type { AddonApiCalls } from "./lib/addon-api";
export { TargetAddonHost } from "./lib/TargetAddonHost";
export { AppHeaderControl, AppHeaderControls } from "./lib/AppHeaderControl";
export {
  getTargetAddonsWithTrigger,
  hasTargetAddonsWithTrigger,
  resolveActiveTargetAddon,
  resolveSecondaryViewTargetAddon,
  toAddonButtonId,
} from "./lib/target-addons";
export {
  addonRegistry,
  filterAddonsByAvailability,
  getAddonKind,
  normalizeAddonEntries,
  resolveAddonEntries,
  resolveAddonTrigger,
} from "./lib/registry";
export type {
  Addon,
  AddonComponentProps,
  AddonConfigMap,
  AddonContext,
  AddonEntry,
  AddonKind,
  AddonRegistryEntry,
  AddonStateKey,
  AddonStateMap,
  AddonTrigger,
  AddonWithKind,
  AddonWithName,
  BareAddonKind,
  ResolvedAddon,
} from "./lib/registry";

export {
  applyAddonOverrides,
  isHostMountedKind,
  isImplementedKind,
  isSwitchableKind,
  SWITCHABLE_KINDS,
} from "./lib/addon-overrides";
export type { AddonOverridesState } from "./lib/addon-overrides";
export {
  ADDON_OVERRIDES_STORAGE_KEY,
  addonOverridesStorageKey,
  loadAddonOverrides,
  saveAddonOverrides,
  usePersistedAddonOverrides,
} from "./lib/addon-overrides-storage";

export {
  isCagedAvailable,
  useIsCagedAvailable,
  useCageDisabled,
  useCreateBlendLayer,
  useCreateFlowLayer,
  useCreateRunoffWater,
  RunoffWaterTuningPanel,
  FLOW_FIELD_OPTION_DEFAULTS,
  FLOW_FIELD_PARAM_DEFAULTS,
  NO_CAGE_FLAG,
} from "./lib/caged-addons";
export type {
  BlendLayerHandle,
  BlendLayerOptions,
  CageIndicatorBadgeConfig,
  FlowFieldParams,
  FlowFieldZoomProfileEntry,
  FlowLayerHandle,
  FlowLayerOptions,
  FlowVolumeInfo,
  RippleSim,
  RunoffWaterEngine,
  RunoffWaterHandle,
  RunoffWaterOptions,
  RunoffWaterParams,
  RunoffWaterTuningControl,
  UvCorrection,
} from "./lib/caged-addons";
export { ADMIN_MODE_FLAG, useIsAdminMode } from "./lib/admin-mode";
export {
  FreeCamera,
  FREE_CAMERA_MAX_PITCH,
  type FreeCameraConfig,
} from "./addons/FreeCamera";

export {
  ALWAYS_ON_TOP_KIND,
  isAlwaysOnTop,
  orderAlwaysOnTopLast,
} from "./addons/AlwaysOnTop";
export type { AlwaysOnTopConfig } from "./addons/AlwaysOnTop";
export {
  getLayerLaunchedAddons,
  keepUnchangedLaunchedEntries,
  withLayerLaunchedAddons,
  type LayerLaunchedAddon,
} from "./lib/layer-launched-addons";
export type {
  AddonWorkflowSpec,
  WorkflowActivityState,
  WorkflowCapture,
  WorkflowCaptureContext,
  WorkflowEngineProps,
} from "./lib/workflow";
export {
  getWorkflowSpec,
  isWorkflowGroup,
  resolveWorkflowGroup,
  resolveWorkflowGroups,
  workflowGroupId,
  type ResolvedWorkflowGroup,
} from "./lib/workflow-groups";
export { WorkflowGroupHost } from "./lib/WorkflowGroupHost";
export { CaptureWorkflowButton } from "./lib/CaptureWorkflowButton";
export {
  runSwitchOn,
  resolveStyleLayerIds,
  switchOnConfig,
  SWITCH_ON_KIND,
} from "./addons/SwitchOn";
export type { SwitchOnConfig, SwitchOnTarget } from "./addons/SwitchOn";
export { useSwitchOn } from "./lib/useSwitchOn";
export {
  CONDITIONAL_LAYER_KIND,
  conditionalLayerConfig,
  conditionRouteOf,
  isShownByCondition,
} from "./addons/ConditionalLayer";
export type {
  ConditionalLayerCondition,
  ConditionalLayerConfig,
  ConditionalLayerContext,
} from "./addons/ConditionalLayer";

export {
  SpotHighlights,
  SpotHighlightsPanel,
  useSpotHighlightsActions,
  useSpotHighlightsLayerRow,
  SPOT_HIGHLIGHTS_LAYER,
  SPOT_HIGHLIGHTS_LAYER_ID,
  SPOT_HIGHLIGHTS_TOOLS_INTERACTION_ID,
  findSpotLayer,
  spotLayerContent,
  spotLayerFromHighlights,
  spotLayerHighlights,
  type Spot,
  type SpotHighlightsConfig,
  type SpotHighlightsState,
  type SpotLayerContent,
  type UseSpotHighlightsLayerRowOptions,
} from "./addons/SpotHighlights";

export {
  TimeSlider,
  TimeSliderPanel,
  TimeSliderInteractionPanel,
  useTimeSliderActions,
  useTimeSeriesLauncher,
  useTimeSliderLayerRow,
  getTimeSliderRowSeed,
  TIME_SLIDER_ICON_COLOR,
  TIME_SLIDER_LAYER,
  TIME_SLIDER_LAYER_ID,
  TIME_SLIDER_PLAY_TOGGLE_ID,
  TIME_SLIDER_TOOLS_INTERACTION_ID,
  TIME_SLIDER_STATE_DEFAULT,
  type ColorFieldSet,
  type TimeSeriesDefinition,
  type TimeSliderConfig,
  type TimeSliderState,
  type UseTimeSliderLayerRowOptions,
} from "./addons/TimeSlider";

export {
  FlowField,
  attachToSharedScene,
  FlowFieldTuningPanel,
  FlowFieldTuningInteractionPanel,
  useFlowFieldActions,
  useFlowFieldLauncher,
  useFlowFieldLayerRow,
  hasFlowFieldSource,
  FLOW_FIELD_LAYER,
  FLOW_FIELD_LAYER_ID,
  FLOW_FIELD_ICON_COLOR,
  FLOW_FIELD_STATUS_ID,
  FLOW_FIELD_TUNING_INTERACTION_ID,
  FLOW_FIELD_COLOR_BY_ID,
  FLOW_FIELD_STATE_DEFAULT,
  type FlowFieldBackdrop,
  type FlowFieldConfig,
  type FlowFieldDefinition,
  type FlowFieldState,
  type FlowFieldTuning,
  type UseFlowFieldLayerRowOptions,
} from "./addons/FlowField";

export {
  VehicleAnimation,
  useVehicleAnimationActions,
  useVehicleAnimationLauncher,
  useVehicleAnimationLayerRow,
  getVehicleAnimationRowSeed,
  buildTrack,
  carParts,
  poseAt,
  projectStops,
  CAR_SHAPE_GTW15,
  VEHICLE_ANIMATION_LAYER,
  VEHICLE_ANIMATION_LAYER_ID,
  VEHICLE_ANIMATION_FOCUS_ID,
  VEHICLE_ANIMATION_PLAY_ID,
  VEHICLE_ANIMATION_STATUS_ID,
  VEHICLE_ANIMATION_STATE_DEFAULT,
  type CarShape,
  type Station,
  type Track,
  type TrackStop,
  type VehicleAnimationConfig,
  type VehicleAnimationDefinition,
  type VehicleAnimationState,
  type VehicleMode,
  type VehicleSchedule,
  type VehicleScheduleDefinition,
  type UseVehicleAnimationLayerRowOptions,
  carStopLabel,
  type CarInfo,
  type CarLine,
  type CarLineStop,
  type SelectedCar,
} from "./addons/VehicleAnimation";

export {
  FloodSimulation,
  FloodPanel,
  FloodInteractionPanel,
  useFloodActions,
  useFloodLauncher,
  useFloodLayerRow,
  formatLevel,
  resolveLook,
  resolveTerrainSource,
  sampleTerrainHeight,
  createFloodLayer,
  mountStaffGauge,
  floodStateStorageKey,
  NRW_DGM1_TERRAIN,
  FLOOD_ICON_COLOR,
  FLOOD_LAYER,
  FLOOD_LAYER_ID,
  FLOOD_LEVEL_STEP,
  FLOOD_LOOK_BOUNDS,
  FLOOD_LOOK_DEFAULT,
  FLOOD_STATE_DEFAULT,
  FLOOD_STATE_STORAGE_KEY,
  FLOOD_TOOLS_INTERACTION_ID,
  WATER_LOOK_DEFAULT,
  WATER_SKIES,
  type WaterLook,
  type WaterSky,
  type FloodDefinition,
  type FloodLook,
  type FloodRange,
  type FloodLayerHandle,
  type FloodLayerOptions,
  type FloodSimulationConfig,
  type FloodState,
  type FloodSurfaceSource,
  type FloodTerrainSource,
  type StaffGaugeHandle,
  type StaffGaugePlacement,
  type UseFloodLayerRowOptions,
} from "./addons/FloodSimulation";
export {
  TiltShift,
  TiltShiftControl,
  TiltShiftPanel,
  TiltShiftInteractionPanel,
  useTiltShiftActions,
  useTiltShiftDebug,
  useTiltShiftLayerRow,
  TILT_SHIFT_ICON_COLOR,
  TILT_SHIFT_LAYER,
  TILT_SHIFT_LAYER_ID,
  TILT_SHIFT_LOOK_BOUNDS,
  TILT_SHIFT_LOOK_DEFAULT,
  TILT_SHIFT_TOOLS_INTERACTION_ID,
  type TiltShiftConfig,
  type TiltShiftControlConfig,
  type TiltShiftLook,
  type TiltShiftState,
  type UseTiltShiftLayerRowOptions,
} from "./addons/TiltShift";
export {
  TrafficAnimation,
  TrafficInteractionPanel,
  useTrafficAnimationActions,
  useTrafficAnimationLayerRow,
  TRAFFIC_ANIMATION_LAYER_ID,
  TRAFFIC_ANIMATION_STATE_DEFAULT,
  TRAFFIC_TOOLS_INTERACTION_ID,
  type TrafficAnimationConfig,
  type TrafficAnimationState,
  type UseTrafficAnimationLayerRowOptions,
} from "./addons/TrafficAnimation";

export {
  ObliqueViewer,
  ObliquePanel,
  ObliqueInteractionPanel,
  useObliqueViewerActions,
  useObliqueLayerRow,
  formatImageLabel,
  resolveBackdropLook,
  resolveDatasets as resolveObliqueDatasets,
  obliqueStateStorageKey,
  WUPPERTAL_OBLIQUE_2024,
  WUPPERTAL_OBLIQUE_2026,
  WUPPERTAL_OBLIQUE_DATASETS,
  BACKDROP_LOOK_BOUNDS as OBLIQUE_BACKDROP_LOOK_BOUNDS,
  BACKDROP_LOOK_DEFAULT as OBLIQUE_BACKDROP_LOOK_DEFAULT,
  OBLIQUE_ICON_COLOR,
  OBLIQUE_LAYER,
  OBLIQUE_LAYER_ID,
  OBLIQUE_FLY_TOGGLE_ID,
  OBLIQUE_TOOLS_INTERACTION_ID,
  OBLIQUE_STATE_DEFAULT,
  OBLIQUE_STATE_STORAGE_KEY,
  type ObliqueBackdropLook,
  type ObliqueDataset,
  type ObliqueHeightDatum,
  type ObliqueCommand,
  type ObliqueRequest,
  type ObliqueViewerConfig,
  type ObliqueViewerState,
  type UseObliqueLayerRowOptions,
} from "./addons/ObliqueViewer";
export {
  SitePlanGeoref,
  useSitePlanActions,
  useSitePlanLayerRow,
  SITE_PLAN_LAYER_ID,
  SITE_PLAN_TOOLS_INTERACTION_ID,
  type CropRect as SitePlanCropRect,
  type SitePlanGeorefConfig,
  type SitePlanInfo,
  type SitePlanSelection,
  type UseSitePlanLayerRowOptions,
} from "./addons/SitePlanGeoref";

export { useHasAddonStateProducer } from "./lib/addon-channels";
export {
  useAddonState,
  useAddonStateSnapshot,
  useRouteAddons,
} from "./lib/AddonStateContext";
export type { AddonStateAction } from "./lib/AddonStateContext";

export { AddonManager, type AddonManagerConfig } from "./addons/AddonManager";
export {
  CameraRestriction,
  type CameraRestrictionConfig,
} from "./addons/CameraRestriction";
export {
  AnnotationControl,
  AnnotationInteractionPanel,
  AnnotationOverlay,
  AnnotationShapeToolbar,
  ANNOTATION_LAYER,
  ANNOTATION_LAYER_ID,
  ANNOTATION_TOOLS_INTERACTION_ID,
  useAnnotationLayerRow,
  useAnnotationActions,
  type AnnotationControlConfig,
  type AnnotationOverlayConfig,
  type AnnotationShape,
  type AnnotationState,
  type UseAnnotationLayerRowOptions,
} from "./addons/Annotation";
export {
  FeatureKeyboardNav,
  type FeatureNavigationModeState,
} from "./addons/FeatureKeyboardNav";
export { featureKeyboardNavTrigger } from "./addons/feature-keyboard-nav/trigger";
export {
  NAV_AXES,
  type CandidateEvaluation,
  type FeatureKeyboardNavConfig,
  type PickExplanation,
  type ProjectedCandidate,
  type ResolvedNavConstants,
} from "./addons/feature-keyboard-nav/types";
export {
  constantsForSharpness,
  resolveNavConstants,
} from "./addons/feature-keyboard-nav/constants";
export {
  costOf,
  pickInDirection,
  rankedKeys,
} from "./addons/feature-keyboard-nav/pick";
export {
  NAV_KEYMAP,
  navHintRows,
  resolveNavBinding,
} from "./addons/feature-keyboard-nav/keymap";
export { GazetteerMode } from "./addons/GazetteerMode";
export { GazetteerSource } from "./addons/GazetteerSource";
export {
  HighlightFromFilter,
  type HighlightFromFilterConfig,
} from "./addons/HighlightFromFilter";
export { HomeOverride, type HomeOverrideConfig } from "./addons/HomeOverride";
export {
  VectorHighlight,
  VectorHighlightControl,
  VectorHighlightShapeTools,
  useHighlightModeActions,
  useHighlightOwnsMapClicks,
  useHighlightLayerRow,
  HIGHLIGHT_LAYER,
  HIGHLIGHT_LAYER_ID,
  HIGHLIGHT_TOOLS_INTERACTION_ID,
  HIGHLIGHT_OPERATIONS_TOGGLE_ID,
  HIGHLIGHT_SHAPES_TOGGLE_ID,
  HighlightInteractionPanel,
  ShapeToolbar,
  HighlightModeButton,
  DEFAULT_SHAPES,
  SHAPE_ICONS,
  SHAPE_LABELS,
  OPERATION_ICONS,
  OPERATION_LABELS,
} from "./addons/VectorHighlight";
export {
  NearestFeature,
  NearestFeatureApotheken,
  NearestFeatureBahnhoefe,
  NearestFeatureKrankenhaeuser,
  useNearestFeatureCategory,
  type FeaturePredicate,
  type FeaturePropertyValue,
  type NearestFeatureApothekenConfig,
  type NearestFeatureBahnhoefeConfig,
  type NearestFeatureKrankenhaeuserConfig,
  type NearestFeatureCategory,
  type NearestFeatureCategoryConfig,
  type NearestFeatureCategoryState,
  type NearestFeatureConfig,
} from "./addons/NearestFeature";
export {
  OriginSearch,
  useOriginLocation,
  useOriginLocationState,
  useOriginRequest,
  useReportOriginResolution,
  type OriginLocation,
  type OriginLocationState,
  type OriginResolution,
  type OriginSearchConfig,
} from "./addons/OriginSearch";
export {
  RouteModePicker,
  type RouteModePickerConfig,
} from "./addons/RouteModePicker";
export {
  Routing,
  RoutingPanel,
  RoutingInteractionPanel,
  DEFAULT_ROUTE_MODE,
  routeCameraTarget,
  useActiveRoute,
  useReleaseActiveRoute,
  useRouteMode,
  useRouteModeRequest,
  useRouteModeState,
  useRouteNavigation,
  useRoutingLayerRow,
  ROUTING_ICON_COLOR,
  ROUTING_LAYER,
  ROUTING_LAYER_ID,
  ROUTING_TOOLS_INTERACTION_ID,
  type ActiveRoute,
  type ActiveRouteState,
  type RouteCameraTarget,
  type RouteMode,
  type RouteModeState,
  type RouteNavigation,
  type RouteNavigationState,
  type RouteProgress,
  type RoutingConfig,
  type UseRoutingLayerRowOptions,
} from "./addons/Routing";
export {
  LocationSimulator,
  createFakeDevice,
  useLocationSimulation,
  type FakeDevice,
  type LocationSimulation,
  type LocationSimulationState,
  type LocationSimulatorConfig,
} from "./addons/LocationSimulator";
export {
  RouteScenarios,
  DEFAULT_SCENARIOS,
  type RouteScenario,
  type RouteScenariosConfig,
} from "./addons/RouteScenarios";
export { RouteToPoint, type RouteToPointConfig } from "./addons/RouteToPoint";
export {
  collectNearestFromIndex,
  primeFeatureIndexes,
  type FeatureIndex,
  type FeatureIndexStatus,
  type IndexedFeatureEntry,
  type NearestFromIndexOptions,
  type NearestFromIndexResult,
} from "./lib/featureIndex";
export {
  resolveStackedSources,
  styleLayerIdsForSource,
  type StackedSource,
} from "./lib/stackedSources";
export type {
  OperationColors,
  HighlightModeState,
  VectorHighlightConfig,
  VectorHighlightControlConfig,
  VectorHighlightShapeToolsProps,
  UseHighlightLayerRowOptions,
  ShapeToolbarProps,
  ShapeToolbarClassNames,
  HighlightOperation,
  HighlightModeButtonProps,
} from "./addons/VectorHighlight";
export {
  LayerVisibility,
  type LayerVisibilityConfig,
} from "./addons/LayerVisibility";
export {
  LibreTerrain,
  useTerrainWhileCameraFree,
  type LibreTerrainConfig,
} from "./addons/LibreTerrain";
export { TiltedModels, type TiltedModelsConfig } from "./addons/TiltedModels";
export {
  MEASUREMENT3D_LAYER_ID,
  MEASUREMENT3D_SAVE_INTERACTION_ID,
  MEASUREMENT3D_TOOLS_INTERACTION_ID,
  registerMeasurement3dHostUi,
  useMeasurement3dActions,
  useMeasurement3dLayerRow,
  useMeasurement3dRuntimeServices,
  type Measurement3dHostUi,
  type Measurement3dInfoBoxProps,
  type Measurement3dRuntimeServices,
} from "./addons/Measurement3d";
export {
  ShadowSimulation,
  ShadowSimulationHeaderControls,
  ShadowIntensityHeaderControls,
  type ShadowSimulationConfig,
  type ShadowSimulationState,
} from "./addons/ShadowSimulation";
export { SHADOW_TOOLS_INTERACTION_ID } from "./addons/ShadowSimulation/ShadowInteractionPanel";
export {
  MapRelay,
  RELAY_PARAM,
  type MapRelayConfig,
  type MapRelayHeard,
  type MapRelayState,
} from "./addons/MapRelay";
export {
  RelayFollower,
  type RelayFollowerConfig,
} from "./addons/RelayFollower";
export { OutletAddon, type OutletConfig } from "./addons/outlet/Outlet";
export { ShowScenes, type ShowScenesConfig } from "./addons/ShowScenes";
export {
  CompareSwipe,
  type CompareSwipeConfig,
} from "./addons/comparing/CompareSwipe";
export {
  CompareArena,
  type CompareArenaConfig,
} from "./addons/comparing/CompareArena";
export {
  COMPARE_MODE,
  orientationApplies,
  type CompareMode,
  type CompareOrientation,
} from "./addons/comparing/compare-modes";
export {
  ComparingControl,
  type ComparingControlConfig,
} from "./addons/comparing/ComparingControl";
export {
  useComparingActions,
  type CompareDefinition,
  type CompareState,
} from "./addons/comparing/comparing-actions";
export {
  useComparingLayerRow,
  COMPARING_LAYER,
  COMPARING_LAYER_ID,
  COMPARING_TOOLS_INTERACTION_ID,
  type UseComparingLayerRowOptions,
} from "./addons/comparing/comparing-layer-row";
export {
  comparingWorkflow,
  seedCompareDefinition,
  COMPARING_WORKFLOW_KIND,
} from "./addons/comparing/comparing-workflow";
export { ComparingPanel } from "./addons/comparing/ComparingPanel";
export {
  useCompareLayerEntries,
  type CompareLayerEntry,
} from "./addons/comparing/comparing-layers";
export {
  InfoBoxZoomImage,
  resolveInfoBoxImageUrl,
  type InfoBoxImageState,
  type InfoBoxImageStep,
  type InfoBoxZoomImageConfig,
} from "./addons/InfoBoxZoomImage";
export {
  VisibleFeatureStatsSource,
  type LayerStatsGroup,
  type LayerStatsRow,
  type MarkShape,
  type VisibleFeatureStatsSourceConfig,
  type VisibleFeatureStatsState,
} from "./addons/VisibleFeatureStatsSource";
export {
  zoomToExtentTrigger,
  type ZoomToExtentConfig,
} from "./addons/ZoomToExtent";
export { CameraOrbit, type CameraOrbitConfig } from "./addons/CameraOrbit";
export {
  StatsReadout,
  VisibleFeatureStatsPanel,
  type ColoredStatsGroup,
  type VisibleFeatureStatsPanelConfig,
} from "./addons/VisibleFeatureStatsPanel";

export { ADDON_INTERACTION_COMPONENTS } from "./lib/interaction-components";
