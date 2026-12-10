import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { faRandom } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { FilterBackdrop, useFilterBackground } from "@carma-mapping/components";

import { starkregenConstants, type DisplayMode, type ValueMode } from "../constants";

/* the bar leaves room for the controls on the left and the menu on the right */
const LEFT = 54;
const TOP = 12;
const RIGHT_GAP = 12 + 38 + 12;

/**
 * One translucent box, always there; the map shows through around the text.
 * An open panel sits inside it, so the box grows downwards while it is open.
 * Its own stacking context (`isolation`) puts the connector, drawn at z-index
 * -1, above the glass and below the row and the panel.
 */
const BOX: CSSProperties = {
  position: "relative",
  isolation: "isolate",
  padding: "4px 10px",
  borderRadius: 10,
  background: "rgba(255, 255, 255, 0.7)",
  color: "black",
  pointerEvents: "auto",
};

const TOP_LINE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  minHeight: 22,
};

const SIDE: CSSProperties = { flex: "1 1 0", display: "flex" };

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
  <div>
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
  /** left in the box, e.g. the switch between max. values and time series */
  additionalControlsToggle?: ReactNode;
  /** replaces the title text in the middle of the box, e.g. a layer row */
  rowContent?: ReactNode;
  /**
   * Shown under the box while given, joined to the element with the id
   * `layer-<panelAnchorId>` (a `LayerRow`) by the geoportal's white connector.
   */
  panel?: ReactNode;
  panelAnchorId?: string;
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
  additionalControlsToggle,
  rowContent,
  panel,
  panelAnchorId,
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

  const { validBg, filterRef, wrapperRef } = useFilterBackground(
    panel && panelAnchorId ? panelAnchorId : null
  );

  return (
    <div
      style={{
        width: windowWidth - LEFT - RIGHT_GAP + "px",
        position: "absolute",
        left: LEFT,
        top: TOP,
        zIndex: 555,
        pointerEvents: "none",
      }}
    >
      <div ref={wrapperRef} style={BOX}>
        {/* opaque and outlined: the geoportal's 80% white vanishes on the glass */}
        {validBg && <FilterBackdrop bgData={validBg} color="#ffffff" shadow />}
        <div style={TOP_LINE}>
          <div style={{ ...SIDE, justifyContent: "flex-start" }}>
            {additionalControlsToggle}
          </div>
          <div style={{ textAlign: "center" }}>
            {rowContent ?? (
              <>
                <b>{titleString}: </b> {what}
              </>
            )}
          </div>
          <div style={{ ...SIDE, justifyContent: "flex-end" }}>
            {possibleModes.length > 1 &&
              (heights ? (
                <ModeLink route="fliessgeschwindigkeiten" label="Fließgeschwindigkeiten" />
              ) : (
                <ModeLink route="hoehen" label="Wassertiefen" />
              ))}
          </div>
        </div>
        {panel && (
          <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 6px" }}>
            <div ref={filterRef}>{panel}</div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ModeSwitcher;
