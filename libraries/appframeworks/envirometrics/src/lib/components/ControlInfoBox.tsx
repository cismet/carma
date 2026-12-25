import type { CSSProperties, ReactNode } from "react";
import Badge from "react-bootstrap/Badge";
import {
  faChartColumn,
  faToggleOff,
  faToggleOn,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import { ResponsiveInfoBox } from "@carma-appframeworks/portals";

import type {
  EnvirometricsBackground,
  EnvirometricsLegendEntry,
  EnvirometricsSimulation,
} from "../types";
import { Legend } from "./Legend";

/* eslint-disable jsx-a11y/anchor-is-valid */

/** the icon names the app configs use, from the old Font Awesome 4 set */
const SIMULATION_ICONS: Record<string, IconDefinition> = {
  "bar-chart": faChartColumn,
};

const CELL: CSSProperties = {
  textAlign: "center",
  paddingLeft: "0px",
  paddingTop: "0px",
  paddingBottom: "0px",
};

const ColumnTitle = ({ children }: { children: ReactNode }) => (
  <h5 style={{ textAlign: "center", margin: "4px", fontSize: "14px" }}>
    <b>{children}</b>
  </h5>
);

/** a column of the info box: a title over its controls */
const Column = ({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) => (
  <table>
    <tbody>
      <tr>
        <td style={CELL}>
          <ColumnTitle>{title}</ColumnTitle>
        </td>
      </tr>
      <tr style={{ height: "100%" }}>
        <td style={CELL}>{children}</td>
      </tr>
    </tbody>
  </table>
);

const Chip = ({
  active,
  children,
  style,
}: {
  active: boolean;
  children: ReactNode;
  style?: CSSProperties;
}) => (
  <Badge
    style={{ padding: 4, ...style }}
    variant={active ? "primary" : "secondary"}
  >
    {children}
  </Badge>
);

const SimulationColumn = ({
  simulationTitle,
  simulationLabels,
}: {
  simulationTitle: string;
  simulationLabels: ReactNode[];
}) => (
  <Column title={simulationTitle}>
    <table style={{ width: "100%" }}>
      <tbody>
        <tr>
          <td style={{ textAlign: "center", verticalAlign: "middle" }}>
            {simulationLabels[0]} {simulationLabels[1]}
          </td>
        </tr>
        <tr>
          <td>
            {simulationLabels[2]} {simulationLabels[3]}
          </td>
        </tr>
      </tbody>
    </table>
  </Column>
);

const MapColumn = ({
  backgrounds,
  selectedBackgroundIndex,
  setBackgroundIndex,
}: {
  backgrounds: EnvirometricsBackground[];
  selectedBackgroundIndex: number;
  setBackgroundIndex: (index: number) => void;
}) => (
  <Column title="Karte">
    {backgrounds.map((item, index) => (
      <a
        key={"backgroundChanger." + index}
        title={item.title}
        style={{ cursor: "pointer" }}
        onClick={() => setBackgroundIndex(index)}
      >
        <img
          alt=""
          style={{
            marginLeft: 7,
            display: "inline",
            ...(selectedBackgroundIndex === index
              ? { border: "3px solid #5f83b8" }
              : {}),
          }}
          width="36px"
          src={item.src}
        />
      </a>
    ))}
  </Column>
);

type ToggleColumnProps = {
  toggleTitle: string;
  toggleEnabled: boolean;
  setToggleEnabled: (enabled: boolean) => void;
  toggleClickable: boolean;
  toggleEnabledTooltip?: string;
  toggleDisabledTooltip?: string;
  toggleEnabledText?: string;
  toggleDisabledText?: string;
};

const ToggleColumn = ({
  toggleTitle,
  toggleEnabled,
  setToggleEnabled,
  toggleClickable,
  toggleEnabledTooltip = "",
  toggleDisabledTooltip = "",
  toggleEnabledText = "An",
  toggleDisabledText = "Aus",
}: ToggleColumnProps) => (
  <Column title={toggleTitle}>
    <a
      style={{
        textDecoration: "none",
        cursor: toggleClickable ? "pointer" : "not-allowed",
      }}
      onClick={() => {
        if (toggleClickable) setToggleEnabled(!toggleEnabled);
      }}
      title={toggleEnabled ? toggleEnabledTooltip : toggleDisabledTooltip}
    >
      <Chip active={toggleEnabled && toggleClickable} style={{ width: 39 }}>
        <FontAwesomeIcon icon={toggleEnabled ? faToggleOn : faToggleOff} />
        {" " + (toggleEnabled ? toggleEnabledText : toggleDisabledText)}
      </Chip>
    </a>
  </Column>
);

export type ControlInfoBoxProps = {
  pixelwidth: number;
  selectedSimulation: number;
  simulations: EnvirometricsSimulation[];
  setSelectedSimulation: (index: number) => void;
  legendObject: EnvirometricsLegendEntry[];
  backgrounds: EnvirometricsBackground[];
  selectedBackgroundIndex: number;
  setBackgroundIndex: (index: number) => void;
  additionalLayers?: string[];
  setAdditionalLayers: (layers: string[]) => void;
  animationSwitch?: boolean;
  animationEnabled?: boolean;
  setAnimationEnabled?: (enabled: boolean) => void;
  toggleSwitch?: boolean;
  toggleTitle?: string;
  simulationTitle?: string;
  toggleEnabled?: boolean;
  setToggleEnabled?: (enabled: boolean) => void;
  toggleClickable?: boolean;
  toggleEnabledTooltip?: string;
  toggleDisabledTooltip?: string;
  toggleEnabledText?: string;
  toggleDisabledText?: string;
  /** column order: S simulations, M map backgrounds, T toggle */
  order?: string[];
  showModalMenu: (section: string) => void;
};

/**
 * The info box of an envirometrics map: the legend, the chosen scenario with
 * its description, and the columns to choose the scenario, the background map
 * and the app's toggle (e.g. HW-Schutz).
 */
export const ControlInfoBox = ({
  pixelwidth,
  selectedSimulation,
  simulations,
  setSelectedSimulation,
  legendObject,
  backgrounds,
  selectedBackgroundIndex,
  setBackgroundIndex,
  additionalLayers = [],
  setAdditionalLayers,
  animationSwitch = false,
  animationEnabled = false,
  setAnimationEnabled = () => undefined,
  toggleSwitch = false,
  toggleTitle = "ToogleTitle",
  simulationTitle = "Simulation",
  toggleEnabled = false,
  setToggleEnabled = () => undefined,
  toggleClickable = true,
  toggleEnabledTooltip,
  toggleDisabledTooltip,
  toggleEnabledText,
  toggleDisabledText,
  order = ["S", "M", "T"],
  showModalMenu,
}: ControlInfoBoxProps) => {
  const simulation = simulations[selectedSimulation];

  const simulationLabels = simulations.map((item, index) => {
    const additionalLayer =
      item["additionalLayerConfig"] && typeof item["layer"] === "string"
        ? (item["layer"] as string)
        : undefined;
    const active = additionalLayer
      ? additionalLayers.includes(additionalLayer)
      : selectedSimulation === index;
    return (
      <a
        key={"simulation." + index}
        style={{ textDecoration: "none", cursor: "pointer" }}
        onClick={() => {
          if (!additionalLayer) {
            setSelectedSimulation(index);
            return;
          }
          setAdditionalLayers(
            additionalLayers.includes(additionalLayer)
              ? additionalLayers.filter((layer) => layer !== additionalLayer)
              : [...additionalLayers, additionalLayer]
          );
        }}
      >
        <Chip active={active}>{item.name}</Chip>
      </a>
    );
  });

  let toggleComponent: ReactNode = null;
  if (animationSwitch) {
    toggleComponent = (
      <ToggleColumn
        toggleTitle="Animation"
        toggleEnabled={animationEnabled}
        setToggleEnabled={setAnimationEnabled}
        toggleEnabledTooltip="Fließgeschehen ausblenden"
        toggleDisabledTooltip="Fließgeschehen darstellen"
        toggleClickable={true}
      />
    );
  } else if (toggleSwitch) {
    toggleComponent = (
      <ToggleColumn
        toggleTitle={toggleTitle}
        toggleEnabled={toggleEnabled}
        setToggleEnabled={setToggleEnabled}
        toggleClickable={toggleClickable}
        {...(toggleEnabledTooltip !== undefined
          ? { toggleEnabledTooltip }
          : {})}
        {...(toggleDisabledTooltip !== undefined
          ? { toggleDisabledTooltip }
          : {})}
        {...(toggleEnabledText !== undefined ? { toggleEnabledText } : {})}
        {...(toggleDisabledText !== undefined ? { toggleDisabledText } : {})}
      />
    );
  }

  const columns: Record<string, ReactNode> = {
    S: (
      <SimulationColumn
        key="S"
        simulationTitle={simulationTitle}
        simulationLabels={simulationLabels}
      />
    ),
    M: (
      <MapColumn
        key="M"
        backgrounds={backgrounds}
        selectedBackgroundIndex={selectedBackgroundIndex}
        setBackgroundIndex={setBackgroundIndex}
      />
    ),
    T: toggleComponent ? <div key="T">{toggleComponent}</div> : null,
  };

  const icon = simulation?.icon ? SIMULATION_ICONS[simulation.icon] : undefined;

  return (
    <ResponsiveInfoBox
      panelClick={() => undefined}
      pixelwidth={pixelwidth}
      fixedRow={false}
      controlOrder={10}
      infoBoxDataAttributes={{ "data-testid": "envirometrics-info-box" }}
      header={
        <table onClick={(e) => e.stopPropagation()} style={{ width: "100%" }}>
          <tbody>
            <tr>
              <td style={{ opacity: 0.9, padding: 0 }}>
                <Legend legendObjects={legendObject} />
              </td>
            </tr>
          </tbody>
        </table>
      }
      alwaysVisibleDiv={
        <h4 style={{ margin: 0 }}>
          {icon && <FontAwesomeIcon icon={icon} />} {simulation?.title}
        </h4>
      }
      collapsibleDiv={
        <div>
          <p style={{ marginBottom: 5 }}>
            {simulation?.subtitle}{" "}
            <a
              style={{ color: "#337ab7", cursor: "pointer" }}
              onClick={() => showModalMenu("szenarien")}
            >
              (mehr)
            </a>
          </p>
          <div
            style={{
              width: "100%",
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-around",
            }}
          >
            {order.map((key) => columns[key])}
          </div>
        </div>
      }
    />
  );
};

export default ControlInfoBox;
