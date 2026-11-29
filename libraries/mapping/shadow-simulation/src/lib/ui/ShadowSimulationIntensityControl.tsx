import { faSliders } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import type { ShadowSimulationState } from "../contracts/shadow-simulation";
import { DEFAULT_SHADOW_INTENSITY } from "../core/shadow-types";
import { getRangeProgressStyle } from "./shadow-control-utils";

/**
 * How dark the shadows are drawn. It sits in the layer info view where other
 * layers show their transparency, because it is the shadows' counterpart of
 * it; the sun's date and time are set in the panel the row's readout opens.
 */
export const ShadowSimulationIntensityControl = ({
  state,
  setState,
  displaySettingsEnabled = true,
}: {
  state: ShadowSimulationState;
  setState: (state: ShadowSimulationState) => void;
  /** Offer the button that opens the display settings dialog. */
  displaySettingsEnabled?: boolean;
}) => {
  const intensity = state.shadowIntensity ?? DEFAULT_SHADOW_INTENSITY;
  return (
    <div
      className="flex w-full min-w-0 items-center gap-2"
      data-test-id="shadow-simulation-intensity-control"
    >
      <label
        className="mb-0 whitespace-nowrap text-[15px]"
        htmlFor="shadow-simulation-intensity"
      >
        Intensität:
      </label>
      <input
        id="shadow-simulation-intensity"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={intensity}
        onChange={(event) =>
          setState({
            ...state,
            shadowIntensity: Number(event.currentTarget.value),
          })
        }
        className="shadow-simulation-range min-w-0 flex-1 cursor-pointer"
        style={getRangeProgressStyle(intensity, 0, 1)}
        aria-label="Schattenintensität"
        data-test-id="shadow-simulation-intensity"
      />
      <span className="w-10 whitespace-nowrap text-right text-sm tabular-nums">
        {Math.round(intensity * 100)}%
      </span>
      {displaySettingsEnabled && (
        <button
          type="button"
          className="inline-flex items-center justify-center p-1 text-neutral-700 hover:text-amber-700"
          aria-label="Darstellungseinstellungen"
          title="Darstellungseinstellungen"
          aria-expanded={state.showDisplaySettings ?? false}
          onClick={() =>
            setState({
              ...state,
              showDisplaySettings: !state.showDisplaySettings,
            })
          }
          data-test-id="shadow-simulation-display-settings"
        >
          <FontAwesomeIcon icon={faSliders} />
        </button>
      )}
    </div>
  );
};
