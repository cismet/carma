/// <reference path="./global.d.ts" />
import { annotations } from "./lib/annotations";
import {
  callApiFunction,
  listApiFunctions,
  printApiHelp,
  registerApiFunctions,
} from "./lib/api";
import { camera } from "./lib/camera";
import { config } from "./lib/config";
import { coreApiFunctions } from "./lib/core-api";
import { gazetteer } from "./lib/gazetteer";
import { mapping, mapping2D, mapping3D } from "./lib/mapping";
import { nuke } from "./lib/nuke";
import { ui } from "./lib/ui";

registerApiFunctions(coreApiFunctions);

export const carma = {
  /** run an API function by name, its input checked against its description */
  call: callApiFunction,
  /** the API functions on this page, with descriptions and input schemas */
  list: listApiFunctions,
  /** the same as readable text in the console; `carma.help("layer")` filters */
  help: printApiHelp,
  annotations,
  camera,
  config,
  gazetteer,
  mapping,
  mapping2D,
  mapping3D,
  nuke,
  ui,
} as const;

export {
  CarmaApiError,
  callApiFunction,
  declareApiFunctions,
  defineApiFunction,
  describeApi,
  describeApiFunction,
  formatApiHelp,
  isApiFunctionRegistered,
  listApiFunctions,
  registerApiFunctions,
} from "./lib/api";
export type {
  ApiCalls,
  ApiDocument,
  ApiErrorCode,
  ApiFunction,
  ApiFunctionDescription,
  ApiFunctionInfo,
  CallOptions,
  JsonSchema,
} from "./lib/api";
export {
  configApi,
  coreApiFunctions,
  mapping2DApi,
  mapping3DApi,
} from "./lib/core-api";
export type { CoreApiCalls } from "./lib/core-api";

export { registerAnnotations } from "./lib/annotations";
export type {
  AddMeasurementsOptions,
  AnnotationCoordinate,
  AnnotationsAdapter,
  AnnotationsFacade,
  AnnotationsState,
  AnnotationSummary,
  CreateMeasurementOptions,
} from "./lib/annotations";

export { registerCamera } from "./lib/camera";
export type {
  CameraAdapter,
  CameraFacade,
  CameraFlightOptions,
  CameraLookAtOptions,
  CameraPose,
  EcefVector,
} from "./lib/camera";

export { registerConfig } from "./lib/config";
export type {
  ConfigAdapter,
  ConfigFacade,
  MappingConfig,
  MappingConfigBackgroundLayer,
  MappingConfigLayer,
} from "./lib/config";

export {
  registerFeatureSelector2D,
  registerMapLayers,
  registerMapModeController,
  registerMapping,
  type MapModeController,
} from "./lib/mapping";
export type {
  MapAdapter,
  MapLayersAdapter,
  MappingFacade,
  Mapping2DFacade,
  Mapping3DFacade,
  Map3DState,
  MapMode,
  HomeView,
  Position2D,
  CameraPosition3D,
  BackgroundLayerInfo,
  FeatureSelection,
  FeatureSelector2D,
  FeatureWhere,
  SelectFeatureRequest,
  StackEntryPatch,
  WorkflowGroupSpec,
} from "./lib/mapping";

export { registerNuke } from "./lib/nuke";
export type {
  NukeAdapter,
  NukeCommand,
  NukeFacade,
  NukeInventory,
  NukeOptions,
} from "./lib/nuke";

export { registerUi } from "./lib/ui";
export type {
  ControlsHideRequest,
  InfoBoxAction,
  InfoBoxNote,
  UiAdapter,
  UiFacade,
} from "./lib/ui";

export { registerGazetteer } from "./lib/gazetteer";
export type {
  GazetteerAdapter,
  GazetteerContribution,
  GazetteerFacade,
  GazetteerMode,
  GazetteerSource,
} from "./lib/gazetteer";
