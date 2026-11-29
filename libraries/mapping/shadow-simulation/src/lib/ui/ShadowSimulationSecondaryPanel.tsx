import { useMemo } from "react";

import { faArrowRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import {
  type ShadowDateState,
  type ShadowSimulationState,
} from "../contracts/shadow-simulation";
import { getSolarPosition, type SolarLocation } from "../core/solar-position";
import { resetShadowDateState } from "../core/shadow-date-state";
import { resetShadowSimulationState } from "../core/shadow-state";
import { ShadowSimulationQuickSettings } from "./ShadowSimulationQuickSettings";

export const ShadowSimulationSecondaryPanel = ({
  location,
  state,
  setState,
  dateState,
  setDateState,
}: {
  location: SolarLocation;
  state: ShadowSimulationState;
  setState: (state: ShadowSimulationState) => void;
  dateState: ShadowDateState;
  setDateState: (state: ShadowDateState) => void;
}) => {
  const position = useMemo(
    () => getSolarPosition(dateState, location),
    [dateState, location]
  );

  return (
    <div className="w-full" data-test-id="shadow-simulation-secondary-panel">
      <div className="grid grid-cols-1 gap-x-8 gap-y-4 lg:grid-cols-2">
        <ShadowSimulationQuickSettings
          location={location}
          state={state}
          setState={setState}
          dateState={dateState}
          setDateState={setDateState}
        />
        {/* the free cell beside Animation, level with its buttons */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 self-end text-sm">
          <span className="whitespace-nowrap tabular-nums text-neutral-500">
            Höhe {position.elevationDegrees.toFixed(0)}° · Azimut{" "}
            {position.azimuthDegrees.toFixed(0)}°
          </span>
          <button
            type="button"
            className="flex items-center gap-2 whitespace-nowrap text-neutral-600 hover:text-amber-700"
            onClick={() => {
              setState(resetShadowSimulationState(state));
              setDateState(resetShadowDateState(dateState, location));
            }}
          >
            <FontAwesomeIcon icon={faArrowRotateLeft} />
            Zurücksetzen
          </button>
        </div>
      </div>
    </div>
  );
};
