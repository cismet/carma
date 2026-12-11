import { useState } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { faChevronDown, faChevronUp } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import type {
  ShadowDateState,
  ShadowDateStateSetter,
  ShadowSimulationConfig,
  ShadowSimulationState,
  ShadowSimulationStateSetter,
} from "../contracts/shadow-simulation";
import type { SolarLocation } from "../core/solar-position";
import { ShadowSimulationHeaderControlsView } from "./ShadowSimulationHeaderControlsView";
import { ShadowSimulationSecondaryPanel } from "./ShadowSimulationSecondaryPanel";

/**
 * The panel the row's date and time readout opens (`ADDON-UI.md`, surface 3).
 * Collapsed it is the date, the time of day and playback; the chevron adds the
 * sun's position, the reset and the presets. How dark the shadows are is not
 * set here: that is the layer info view's place for transparency.
 */
export const ShadowSimulationRibbon = ({
  config,
  libreMap,
  location,
  state,
  setState,
  dateState,
  setDateState,
}: {
  config?: ShadowSimulationConfig;
  libreMap: MaplibreMap | null;
  location: SolarLocation;
  state: ShadowSimulationState;
  setState: ShadowSimulationStateSetter;
  dateState: ShadowDateState;
  setDateState: ShadowDateStateSetter;
}) => {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="w-full" data-test-id="shadow-simulation-ribbon">
      <div className="flex items-center gap-1.5">
        <ShadowSimulationHeaderControlsView
          config={config}
          libreMap={libreMap}
          state={state}
          setState={setState}
          dateState={dateState}
          setDateState={setDateState}
        />
        <button
          type="button"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-black/5"
          aria-label={
            expanded ? "Einstellungen ausblenden" : "Einstellungen anzeigen"
          }
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          data-test-id="shadow-simulation-ribbon-toggle"
        >
          <FontAwesomeIcon icon={expanded ? faChevronUp : faChevronDown} />
        </button>
      </div>
      {expanded && (
        <div className="mt-2 border-0 border-t border-solid border-gray-200 pt-2">
          <ShadowSimulationSecondaryPanel
            location={location}
            state={state}
            setState={setState}
            dateState={dateState}
            setDateState={setDateState}
          />
        </div>
      )}
    </div>
  );
};
