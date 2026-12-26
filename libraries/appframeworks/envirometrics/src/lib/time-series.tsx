import { useCallback, useMemo, useState } from "react";
import type maplibregl from "maplibre-gl";
import {
  CartesianGrid,
  Label,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { faCircleNotch, faRandom } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {
  TIME_SLIDER_LAYER_ID,
  TIME_SLIDER_TOOLS_INTERACTION_ID,
  TimeSlider,
  TimeSliderPanel,
  useTimeSliderActions,
  useTimeSliderLayerRow,
  type AddonComponentProps,
  type TimeSliderConfig,
} from "@carma-mapping/addons";
import { LayerRow } from "@carma-mapping/components";
import type { Layer } from "@carma-mapping/layers";

import { ModeSwitcher, type ModeSwitcherProps } from "./components/ModeSwitcher";
import { starkregenConstants } from "./constants";
import type { EnvirometricsConfig, EnvirometricsControlState } from "./types";

/**
 * The time series of an envirometrics map: the depths or velocities of the
 * chosen simulation step by step, on the `TimeSlider` addon (the caged
 * crossfade, a stepping WMS layer without cage). The slider is its
 * `TimeSliderPanel`, in the title bar where the Leaflet app had its own.
 *
 * All parts read the addon's `timeSeries` channel, so they must render inside
 * the `AddonProvider` that `EnvirometricsMap` puts around the map.
 */

/** the Leaflet app's defaults, see its `EnviroMetricMap` */
const DEFAULT_INTERMEDIATE_VALUES_COUNT = 20;
const DEFAULT_PLAY_INTERVAL_MS = 20;
const DEFAULT_INITIAL_STEP = 2;
/** the opacity of the Leaflet app's time series images */
const TIME_SERIES_OPACITY = 0.85;

const isTimeSeries = (state: EnvirometricsControlState) =>
  state.valueMode === starkregenConstants.SHOW_TIMESERIES;

/** the series of the current simulation and display mode, if it has one */
const getTimeSeriesConfig = (
  config: EnvirometricsConfig,
  state: EnvirometricsControlState
): TimeSliderConfig | undefined => {
  const simulation = config.simulations[state.selectedSimulation];
  if (!simulation) return undefined;
  const heights = state.displayMode === starkregenConstants.SHOW_HEIGHTS;
  const layers = heights
    ? simulation.depthTimeDimensionLayers
    : simulation.velocityTimeDimensionLayers;
  if (!layers?.length) return undefined;
  return {
    title: heights
      ? "Wassertiefen im zeitlichen Verlauf"
      : "Fließgeschwindigkeiten im zeitlichen Verlauf",
    wmsUrl: config.modelWMS,
    layers,
    labels:
      (heights
        ? simulation.depthTimeDimensionLayerDescriptions
        : simulation.velocityTimeDimensionLayerDescriptions) ?? [],
    styles: (heights ? simulation.depthStyle : simulation.velocityStyle) ?? "",
    intermediateValuesCount:
      state.timeseriesIntermediateValuesCount ??
      DEFAULT_INTERMEDIATE_VALUES_COUNT,
    playIntervalMs:
      state.timeseriesAninationNumerator ?? DEFAULT_PLAY_INTERVAL_MS,
    initialStep: state.timeseriesInitialIndex ?? DEFAULT_INITIAL_STEP,
    opacity: TIME_SERIES_OPACITY,
  };
};

/**
 * What the addon host would pass besides the config and the map. The time
 * series engine reads neither of them, and an envirometrics app has no redux
 * store or layer stack to give.
 */
const NO_HOST = {
  carma: undefined,
  leafletMap: null,
  store: undefined,
  target: null,
} as unknown as Omit<AddonComponentProps<"timeSlider">, "config" | "libreMap">;

/**
 * Puts the series on the map while the map shows the course in time. Leaving
 * that mode unmounts the engine, which takes the series off and stops it; a
 * new simulation or display mode starts its own series at the initial step.
 */
export const EnvirometricsTimeSeries = ({
  map,
  config,
  state,
  enabled = true,
}: {
  map: maplibregl.Map | null;
  config: EnvirometricsConfig;
  state: EnvirometricsControlState;
  enabled?: boolean;
}) => {
  const {
    valueMode,
    displayMode,
    selectedSimulation,
    timeseriesIntermediateValuesCount,
    timeseriesAninationNumerator,
    timeseriesInitialIndex,
  } = state;
  const seriesConfig = useMemo(
    () =>
      getTimeSeriesConfig(config, {
        valueMode,
        displayMode,
        selectedSimulation,
        timeseriesIntermediateValuesCount,
        timeseriesAninationNumerator,
        timeseriesInitialIndex,
      } as EnvirometricsControlState),
    [
      config,
      valueMode,
      displayMode,
      selectedSimulation,
      timeseriesIntermediateValuesCount,
      timeseriesAninationNumerator,
      timeseriesInitialIndex,
    ]
  );
  if (!enabled || !config.timeSeriesAvailable || !isTimeSeries(state)) {
    return null;
  }
  if (!seriesConfig) return null;
  return <TimeSlider config={seriesConfig} libreMap={map} {...NO_HOST} />;
};

/** the title bar's link between the max values and the course in time */
export const TimeSeriesModeLink = ({
  state,
  setValueMode,
}: {
  state: EnvirometricsControlState;
  setValueMode: (mode: EnvirometricsControlState["valueMode"]) => void;
}) => {
  const timeSeries = isTimeSeries(state);
  return (
    <a
      className="renderAsLink"
      style={{ color: "#337ab7", cursor: "pointer" }}
      onClick={() =>
        setValueMode(
          timeSeries
            ? starkregenConstants.SHOW_MAXVALUES
            : starkregenConstants.SHOW_TIMESERIES
        )
      }
    >
      <FontAwesomeIcon icon={faRandom} style={{ marginRight: 5 }} />
      {timeSeries ? "Maximalwerte" : "zeitlicher Verlauf"}
    </a>
  );
};

/**
 * The title bar, with the geoportal's layer row for the series in its middle
 * while the map shows the course in time: icon, title, the step the slider
 * stands on, play. Clicking the step opens and closes the slider under the
 * bar, joined to the row the way the geoportal joins a row and its panel.
 *
 * The row is the addon's (`useTimeSliderLayerRow`); this is its host, with the
 * row in local state where the geoportal keeps it in its layer stack.
 */
export const TimeSeriesModeSwitcher = (
  props: Omit<ModeSwitcherProps, "rowContent" | "panel" | "panelAnchorId">
) => {
  const [row, setRow] = useState<Layer | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);

  const onAdd = useCallback((layer: Layer) => {
    setRow(layer);
    // a new series shows its slider, as the live app's always did
    setPanelOpen(true);
  }, []);
  const onRemove = useCallback(() => setRow(null), []);

  useTimeSliderLayerRow({
    hasRow: Boolean(row),
    // the engine is mounted by `EnvirometricsTimeSeries` whenever the map
    // shows the course in time; without it the series is off and no row comes
    hasEngine: true,
    panelOpen: Boolean(row) && panelOpen,
    onAdd,
    onUpdate: setRow,
    onRemove,
  });

  const showPanel = Boolean(row) && panelOpen;

  return (
    <ModeSwitcher
      {...props}
      rowContent={
        row ? (
          <LayerRow
            layer={row}
            activeButtonId={showPanel ? TIME_SLIDER_TOOLS_INTERACTION_ID : null}
            onInteractionButtonClick={(button) => {
              if (button.id === TIME_SLIDER_TOOLS_INTERACTION_ID) {
                setPanelOpen((open) => !open);
              }
            }}
          />
        ) : undefined
      }
      panel={showPanel ? <TimeSliderPanel /> : undefined}
      panelAnchorId={TIME_SLIDER_LAYER_ID}
    />
  );
};

/** one queried value per time step, as `getFeatureInfoRequest` returns them */
export type TimeSeriesValue = { time: number; value?: number };

export const isTimeSeriesValues = (
  value: unknown
): value is TimeSeriesValue[] => Array.isArray(value);

/** the step the slider stands nearest to, and where it stands in between */
export const useTimeSeriesPosition = () => {
  const { value, stepsPerUnit, stepIndex, snapValue } = useTimeSliderActions();
  const unit = Math.max(stepsPerUnit, 1);
  return {
    /** fractional: 2.5 is half way from the third step to the fourth */
    position: value / unit,
    stepIndex,
    goToStep: (step: number) => snapValue(step * unit),
  };
};

const CHART_SIZE = { width: 230, height: 160 };
const LINE_COLOR = "#7995C5";

/**
 * The queried values over the time of the rain. A grey line marks where the
 * slider stands and carries the value of that step; a click on the chart moves
 * the slider to the step under the pointer.
 */
export const TimeSeriesChart = ({
  values,
  toChartValue,
  toText,
  yTitle,
}: {
  values: TimeSeriesValue[];
  /** the model value (m, m/s) as the chart's y axis counts it */
  toChartValue: (value: number) => number;
  /** the model value as the text at the slider line and in the tooltip */
  toText: (value: number) => string;
  yTitle: string;
}) => {
  const { position, stepIndex, goToStep } = useTimeSeriesPosition();

  if (values.length === 0) {
    return (
      <div
        style={{
          ...CHART_SIZE,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <FontAwesomeIcon
          icon={faCircleNotch}
          spin
          style={{ width: "55%", height: "55%", color: "grey" }}
        />
      </div>
    );
  }

  const data = values.map(({ time, value }) => ({
    time,
    raw: value,
    value: value !== undefined ? toChartValue(value) : undefined,
  }));
  const last = data.length - 1;
  const from = Math.max(0, Math.min(Math.floor(position), last));
  const to = Math.min(from + 1, last);
  const fraction = Math.max(0, Math.min(position - from, 1));
  const lineX = data[from].time + (data[to].time - data[from].time) * fraction;
  const current = values[stepIndex]?.value;

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        userSelect: "none",
      }}
    >
      <LineChart
        {...CHART_SIZE}
        data={data}
        margin={{ top: 1, right: 1, left: 1, bottom: 1 }}
        style={{ fontFamily: "Roboto, sans-serif", cursor: "pointer" }}
        onClick={(chart) => {
          const time = Number(chart?.activeLabel);
          const step = data.findIndex((entry) => entry.time === time);
          if (step >= 0) goToStep(step);
        }}
      >
        <XAxis
          dataKey="time"
          type="number"
          domain={["dataMin", "dataMax"]}
          tick={{ fontSize: 10 }}
        />
        <YAxis
          type="number"
          tickCount={10}
          allowDecimals
          tick={{ fontSize: 10 }}
          width={40}
          tickFormatter={(tick: number) => String(Math.round(tick * 10) / 10)}
        >
          <Label
            value={yTitle}
            angle={-90}
            position="insideLeft"
            fontSize={12}
            style={{ textAnchor: "middle", fill: "grey" }}
          />
        </YAxis>
        <CartesianGrid strokeDasharray="2 3" />
        <Line
          type="monotone"
          dataKey="value"
          stroke={LINE_COLOR}
          isAnimationActive={false}
        />
        <ReferenceLine x={lineX} stroke="grey">
          {current !== undefined && (
            <Label
              value={toText(current)}
              position="insideBottomRight"
              fontSize={12}
              style={{ fill: "#000000B3" }}
            />
          )}
        </ReferenceLine>
        <Tooltip
          isAnimationActive={false}
          content={({ payload }) => {
            const raw = (payload?.[0]?.payload as { raw?: number } | undefined)
              ?.raw;
            if (raw === undefined) return <div />;
            return (
              <div
                style={{
                  borderRadius: 7,
                  background: "white",
                  opacity: 0.7,
                  color: "black",
                  padding: "5px 10px",
                }}
              >
                {toText(raw)}
              </div>
            );
          }}
        />
      </LineChart>
    </div>
  );
};
