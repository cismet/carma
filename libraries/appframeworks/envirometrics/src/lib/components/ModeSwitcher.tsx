import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { faRandom } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import { starkregenConstants, type DisplayMode, type ValueMode } from "../constants";

/* the bar leaves room for the controls on the left and the menu on the right */
const LEFT = 54;
const TOP = 12;
const RIGHT_GAP = 12 + 38 + 12;

const CELL: CSSProperties = {
  textAlign: "center",
  verticalAlign: "middle",
  background: "#ffffff",
  color: "black",
  opacity: 0.9,
};

const useWindowWidth = () => {
  const [width, setWidth] = useState(() =>
    typeof window === "undefined" ? 300 : window.innerWidth
  );
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
};

/** the query part of the hash route, e.g. "?lat=..&zoom=.." of "#/hoehen?lat=..&zoom=.." */
const getHashSearch = () => {
  const hash = window.location.hash;
  const index = hash.indexOf("?");
  return index === -1 ? "" : hash.slice(index);
};

const ModeLink = ({ route, label }: { route: string; label: string }) => (
  <div style={{ float: "right", paddingRight: 10 }}>
    <a
      className="renderAsLink"
      style={{ color: "#337ab7" }}
      href={window.location.origin + window.location.pathname + "#/" + route + getHashSearch()}
    >
      <FontAwesomeIcon icon={faRandom} style={{ marginRight: 5 }} />
      {label}
    </a>
  </div>
);

export type ModeSwitcherProps = {
  displayMode: DisplayMode;
  titleString?: string;
  additionalControls?: ReactNode;
  additionalControlsShown?: boolean;
  additionalControlsToggle?: ReactNode;
  valueMode: ValueMode;
  possibleModes?: DisplayMode[];
};

/**
 * The title bar over the map: the app's title, what the map shows (max.
 * depths or velocities, or their course in time) and a link to the other
 * display mode, when the app has both.
 */
export const ModeSwitcher = ({
  displayMode,
  titleString = "cismet Starkregenkarte",
  additionalControls,
  additionalControlsShown,
  additionalControlsToggle,
  valueMode,
  possibleModes = [starkregenConstants.SHOW_HEIGHTS, starkregenConstants.SHOW_VELOCITY],
}: ModeSwitcherProps) => {
  const windowWidth = useWindowWidth();
  const heights = displayMode === starkregenConstants.SHOW_HEIGHTS;
  const maxValues = valueMode === starkregenConstants.SHOW_MAXVALUES;

  let what: string;
  if (heights) {
    what = maxValues ? "max. Wassertiefen" : "Wassertiefen im zeitlichen Verlauf";
  } else {
    what = maxValues ? "max. Fließgeschwindigkeiten" : "Fließgeschwindigkeiten im zeitlichen Verlauf";
  }

  return (
    <table
      style={{
        width: windowWidth - LEFT - RIGHT_GAP + "px",
        height: "30px",
        position: "absolute",
        left: LEFT,
        top: TOP,
        zIndex: 555,
        border: 0,
      }}
    >
      <tbody>
        <tr>
          <td style={CELL}>
            <div>
              {additionalControlsToggle && (
                <div style={{ float: "left", paddingLeft: 10 }}>{additionalControlsToggle}</div>
              )}
              <b>{titleString}: </b> {what}
              {possibleModes.length > 1 &&
                (heights ? (
                  <ModeLink route="fliessgeschwindigkeiten" label="Fließgeschwindigkeiten" />
                ) : (
                  <ModeLink route="hoehen" label="Wassertiefen" />
                ))}
            </div>
          </td>
        </tr>
        {additionalControls && additionalControlsShown && (
          <tr>
            <td style={CELL}>{additionalControls}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
};

export default ModeSwitcher;
