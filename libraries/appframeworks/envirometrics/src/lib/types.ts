import type { ReactNode } from "react";

import type { DisplayMode, ValueMode } from "./constants";

/**
 * The configuration of an envirometrics app, as the apps already write it for
 * the old `EnviroMetricMap`. Fields this map does not draw yet (velocity,
 * animation, time series) are kept in the type so app configs stay valid.
 */
export type EnvirometricsLegendEntry = {
  title: string;
  lt: number;
  bg: string;
};

export type EnvirometricsSimulation = {
  name: string;
  title: string;
  subtitle?: string;
  icon?: string;
  depthLayer?: string;
  depthStyle?: string;
  velocityLayer?: string;
  velocityStyle?: string;
  directionsLayer?: string;
  /** the old map always drew the arrows with "starkregen:direction" */
  directionStyle?: string;
  /** the layer to draw, when it depends on the state (e.g. the HW-Schutz toggle) */
  getLayer?: (state: EnvirometricsControlState) => string;
  /** the layers to query on a click, when they differ from the drawn one */
  getFeatureInfoLayer?: (state: EnvirometricsControlState) => string;
  depthTimeDimensionLayers?: string[];
  velocityTimeDimensionLayers?: string[];
  /** what the time slider shows per step, e.g. "00h 05m" */
  depthTimeDimensionLayerDescriptions?: string[];
  velocityTimeDimensionLayerDescriptions?: string[];
  /** minutes since the rain began, one per time step */
  timeDimensionLayerX?: number[];
  animation?: string;
  animationPrefix?: string;
  animationPostfix?: string;
  [key: string]: unknown;
};

export type EnvirometricsBackground = {
  /** layer keys with opacity, e.g. "rvrGrundriss@100|trueOrtho2024@75" */
  layerkey: string;
  src: string;
  title: string;
};

export type EnvirometricsConfig = {
  modelWMS: string;
  simulations: EnvirometricsSimulation[];
  backgrounds: EnvirometricsBackground[];
  heightsLegend: EnvirometricsLegendEntry[];
  velocityLegend?: EnvirometricsLegendEntry[];
  possibleModes?: DisplayMode[];
  columnOrder?: string[];
  toggleSwitch?: boolean;
  toggleTitle?: string;
  simulationTitle?: string;
  toggleEnabledText?: string;
  toggleDisabledText?: string;
  toggleEnabledTooltip?: string;
  toggleDisabledTooltip?: string;
  animationSwitch?: boolean;
  hideMeasurements?: boolean;
  minFeatureInfoZoom?: number;
  minAnimationZoom?: number;
  /** the model raster's grid, for the outline of the queried cell */
  upperleftX?: number;
  upperleftY?: number;
  pixelsize?: number;
  getRoundedDepthValueStringForValue?: (value: number) => string;
  getRoundedVelocityValueStringForValue?: (value: number) => string;
  additionalLegends?: Record<
    string,
    { title: string; legend: EnvirometricsLegendEntry[] }
  >;
  timeSeriesAvailable?: boolean;
  rasterfariURL?: string;
  [key: string]: unknown;
};

export type EnvirometricsControlState = {
  displayMode: DisplayMode;
  valueMode: ValueMode;
  selectedSimulation: number;
  selectedBackground: number;
  featureInfoModeActivated: boolean;
  /** metres, -1 without water, FEATURE_INFO_VALUE_LOADING while asking */
  currentFeatureInfoValue?: number | unknown[];
  /** EPSG:3857 metres */
  currentFeatureInfoPosition?: [number, number];
  currentFeatureInfoSelectedSimulation?: number;
  currentFeatureInfoSelectedDisplayMode?: DisplayMode;
  currentFeatureInfoSelectedValueMode?: ValueMode;
  customInfoBoxToggleState?: boolean;
  animationEnabled?: boolean;
  additionalLayers?: string[];
  /** time series: sub-steps between two steps of the crossfade. Default: 20 */
  timeseriesIntermediateValuesCount?: number;
  /** time series: milliseconds per sub-step while playing. Default: 20 */
  timeseriesAninationNumerator?: number;
  /** time series: the step the slider starts on. Default: 2 */
  timeseriesInitialIndex?: number;
  [key: string]: unknown;
};

export type EnvirometricsSetters = {
  setAnimationEnabled: (enabled: boolean) => void;
  setBackgroundIndex: (index: number) => void;
  setAdditionalLayers: (layers: string[]) => void;
  setSelectedSimulation: (index: number) => void;
  setDisplayMode: (mode: DisplayMode) => void;
  setValueMode: (mode: ValueMode) => void;
  setCurrentFeatureInfoValue: (
    value: EnvirometricsControlState["currentFeatureInfoValue"]
  ) => void;
  setCurrentFeatureInfoPosition: (
    position: [number, number] | undefined
  ) => void;
  setFeatureInfoModeActivation: (activated: boolean) => void;
  setCurrentFeatureInfoSelectedSimulation: (index: number | undefined) => void;
  setCurrentFeatureInfoSelectedDisplayMode: (
    mode: DisplayMode | undefined
  ) => void;
  setCurrentFeatureInfoSelectedValueMode: (mode: ValueMode | undefined) => void;
  setCustomInfoBoxToggleState: (state: boolean | undefined) => void;
  /** asks the model at a point, as a click in feature info mode does */
  executeFeatureInfoRequest: (latlng: { lat: number; lng: number }) => void;
};

type CustomFeatureInfoUI = (args: {
  state: EnvirometricsControlState;
  config: EnvirometricsConfig;
}) => ReactNode;

export type CustomFeatureInfoUIs = {
  maxDepth?: CustomFeatureInfoUI;
  /** the course in time of the depths, in place of the chart */
  tsDepths?: CustomFeatureInfoUI;
  /** the course in time of the velocities, in place of the chart */
  tsVelocities?: CustomFeatureInfoUI;
  [key: string]: unknown;
};
