import type { ReactNode } from "react";
import Button from "react-bootstrap/Button";
import { faCrosshairs, faTimes } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import { FEATURE_INFO_VALUE_LOADING, starkregenConstants } from "../constants";
import {
  getRoundedDepthValueStringForValue,
  getRoundedVelocityValueStringForValue,
} from "../feature-info";
import type {
  CustomFeatureInfoUIs,
  EnvirometricsConfig,
  EnvirometricsControlState,
  EnvirometricsLegendEntry,
} from "../types";
import { isDarkColor } from "./Legend";
import {
  isTimeSeriesValues,
  TimeSeriesChart,
  useTimeSeriesPosition,
} from "../time-series";

/* eslint-disable jsx-a11y/anchor-is-valid */

const NO_VALUE_COLOR = "#7e7e7e";

type FeatureInfoBoxProps = {
  header: string;
  noValueText: string;
  legendObject: EnvirometricsLegendEntry[];
  featureValueProcessor: (value: number) => ReactNode;
  state: EnvirometricsControlState;
  onClose: () => void;
  showModalMenu: (section: string) => void;
  valueUI?: ReactNode;
  width?: string;
  /** the value the header is coloured by, when it is not the queried scalar */
  headerValue?: number;
};

/**
 * The box with the queried model value: the header coloured by the legend
 * class of the value, the value, and the link to the notes on reliability.
 */
const FeatureInfoBox = ({
  header,
  noValueText,
  legendObject,
  featureValueProcessor,
  state,
  onClose,
  showModalMenu,
  valueUI,
  width = "205px",
  headerValue,
}: FeatureInfoBoxProps) => {
  const value = state.currentFeatureInfoValue;
  const scalar = typeof value === "number" ? value : undefined;
  const colorValue = headerValue ?? scalar;
  const sameQuery =
    state.valueMode === state.currentFeatureInfoSelectedValueMode &&
    state.displayMode === state.currentFeatureInfoSelectedDisplayMode;

  let headerColor = NO_VALUE_COLOR;
  if (sameQuery && colorValue !== undefined && colorValue > 0) {
    for (const item of legendObject) {
      if (colorValue > item.lt) headerColor = item.bg;
    }
  }
  const textColor = isDarkColor(headerColor) ? "white" : "black";

  let body: ReactNode;
  if (value === undefined || value === null) {
    body = <p style={{ margin: 0 }}>{noValueText}</p>;
  } else if (valueUI) {
    body = valueUI;
  } else {
    body = (
      <h2
        style={{
          marginTop: 0,
          marginBottom: 0,
          textAlign: "center",
          fontSize: "30px",
        }}
      >
        {scalar === FEATURE_INFO_VALUE_LOADING
          ? "..."
          : scalar !== undefined
          ? featureValueProcessor(scalar)
          : null}
      </h2>
    );
  }

  return (
    <div
      data-test-id="envirometrics-feature-info-box"
      style={{
        pointerEvents: "auto",
        marginBottom: 5,
        marginLeft: "auto",
        width,
        fontFamily: "Helvetica Neue, Arial, Helvetica, sans-serif",
        fontSize: "0.75rem",
      }}
    >
      <div
        style={{
          opacity: 0.9,
          display: "flex",
          justifyContent: "space-between",
          padding: "0 2px",
          background: headerColor,
          color: textColor,
        }}
      >
        <span>{header}</span>
        <a
          style={{ color: textColor, cursor: "pointer" }}
          onClick={onClose}
          title="schließen"
        >
          <FontAwesomeIcon icon={faTimes} />
        </a>
      </div>
      <div
        style={{
          opacity: 0.9,
          background: "#f5f5f5",
          border: "1px solid #e3e3e3",
          padding: "9px 9px 2px 9px",
        }}
      >
        {body}
        {value !== undefined && value !== null && (
          <div style={{ textAlign: "center", paddingBottom: 2 }}>
            <a
              style={{ color: "#337ab7", cursor: "pointer" }}
              onClick={() => showModalMenu("aussagekraft")}
            >
              Information zur Aussagekraft
            </a>
          </div>
        )}
      </div>
    </div>
  );
};

const FeatureInfoModeButton = ({
  onActivate,
  title,
}: {
  onActivate: () => void;
  title: string;
}) => (
  <div style={{ marginBottom: 5, textAlign: "right", pointerEvents: "auto" }}>
    <Button
      style={{
        color: "#343434",
        backgroundImage: "linear-gradient(to bottom,#fff 0,#e0e0e0 100%)",
      }}
      variant="secondary"
      id="cmdShowGetFeatureInfo"
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        onActivate();
      }}
    >
      <FontAwesomeIcon icon={faCrosshairs} />
    </Button>
  </div>
);

const buttonTitle = (state: EnvirometricsControlState) => {
  const heights = state.displayMode === starkregenConstants.SHOW_HEIGHTS;
  const maxValues = state.valueMode === starkregenConstants.SHOW_MAXVALUES;
  if (heights) {
    return maxValues
      ? "Maximalen Wassertiefe abfragen"
      : "Wassertiefen im zeitlichen Verlauf abfragen";
  }
  return maxValues
    ? "Maximale Fließgeschwindigkeit abfragen"
    : "Fließgeschwindigkeit im zeitlichen Verlauf abfragen";
};

/**
 * The feature info part of the info box: the button that starts the query
 * mode, or, while it is on, the box with the queried value.
 *
 * With the course in time the box draws the queried values as a chart tied to
 * the time slider.
 */
export const FeatureInfoControls = ({
  state,
  config,
  setFeatureInfoModeActivation,
  showModalMenu,
  customFeatureInfoUIs,
}: {
  state: EnvirometricsControlState;
  config: EnvirometricsConfig;
  setFeatureInfoModeActivation: (activated: boolean) => void;
  showModalMenu: (section: string) => void;
  customFeatureInfoUIs?: CustomFeatureInfoUIs;
}) => {
  const maxValues = state.valueMode === starkregenConstants.SHOW_MAXVALUES;
  if (!state.featureInfoModeActivated) {
    return (
      <FeatureInfoModeButton
        onActivate={() => setFeatureInfoModeActivation(true)}
        title={buttonTitle(state)}
      />
    );
  }
  const onClose = () => setFeatureInfoModeActivation(false);
  if (!maxValues) {
    return (
      <TimeSeriesFeatureInfoBox
        {...{ state, config, onClose, showModalMenu, customFeatureInfoUIs }}
      />
    );
  }
  if (state.displayMode === starkregenConstants.SHOW_HEIGHTS) {
    return (
      <FeatureInfoBox
        header="Maximale Wassertiefe"
        noValueText="Klick in die Karte zur Abfrage der simulierten max. Wassertiefe"
        legendObject={config.heightsLegend}
        featureValueProcessor={
          config.getRoundedDepthValueStringForValue ??
          getRoundedDepthValueStringForValue
        }
        valueUI={customFeatureInfoUIs?.maxDepth?.({ state, config })}
        {...{ state, onClose, showModalMenu }}
      />
    );
  }
  return (
    <FeatureInfoBox
      header="Maximale Fließgeschwindigkeit"
      noValueText="Klick in die Karte zur Abfrage der simulierten max. Fließgeschwindigkeit"
      legendObject={config.velocityLegend ?? []}
      featureValueProcessor={
        config.getRoundedVelocityValueStringForValue ??
        getRoundedVelocityValueStringForValue
      }
      {...{ state, onClose, showModalMenu }}
    />
  );
};

/**
 * The feature info box with the course in time: the queried values of every
 * step as a chart, the header coloured by the value of the step the slider
 * stands on.
 */
const TimeSeriesFeatureInfoBox = ({
  state,
  config,
  onClose,
  showModalMenu,
  customFeatureInfoUIs,
}: {
  state: EnvirometricsControlState;
  config: EnvirometricsConfig;
  onClose: () => void;
  showModalMenu: (section: string) => void;
  customFeatureInfoUIs?: CustomFeatureInfoUIs;
}) => {
  const { stepIndex } = useTimeSeriesPosition();
  const heights = state.displayMode === starkregenConstants.SHOW_HEIGHTS;
  const value = state.currentFeatureInfoValue;
  const values = isTimeSeriesValues(value) ? value : undefined;
  const depthText =
    config.getRoundedDepthValueStringForValue ??
    getRoundedDepthValueStringForValue;
  const velocityText =
    config.getRoundedVelocityValueStringForValue ??
    getRoundedVelocityValueStringForValue;
  const customUI = heights
    ? customFeatureInfoUIs?.tsDepths?.({ state, config })
    : customFeatureInfoUIs?.tsVelocities?.({ state, config });
  return (
    <FeatureInfoBox
      header={
        heights
          ? "Wassertiefen im zeitlichen Verlauf"
          : "Fließgeschwindigkeit im zeitlichen Verlauf"
      }
      noValueText={
        heights
          ? "Klick in die Karte zur Abfrage der Wassertiefen im zeitlichen Verlauf"
          : "Klick in die Karte zur Abfrage der simulierten Fließgeschwindigkeiten im zeitlichen Verlauf"
      }
      legendObject={
        (heights ? config.heightsLegend : config.velocityLegend) ?? []
      }
      featureValueProcessor={heights ? depthText : velocityText}
      width="250px"
      headerValue={values?.[stepIndex]?.value}
      valueUI={
        customUI ??
        (values && (
          <TimeSeriesChart
            values={values}
            toChartValue={
              heights
                ? (depth) => Math.round(depth * 100)
                : (velocity) => Math.round(velocity * 100) / 100
            }
            toText={heights ? depthText : velocityText}
            yTitle={heights ? "Tiefe in cm" : "Geschwindigkeit in m/s"}
          />
        ))
      }
      {...{ state, onClose, showModalMenu }}
    />
  );
};

export default FeatureInfoControls;
