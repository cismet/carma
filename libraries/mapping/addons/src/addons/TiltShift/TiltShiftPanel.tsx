import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { Slider, Tooltip } from "antd";

import {
  TILT_SHIFT_LOOK_BOUNDS,
  useTiltShiftActions,
  type TiltShiftLook,
} from "./tilt-shift-actions";

const formatPercent = (share: number): string =>
  `${Math.round(share * 100).toLocaleString("de-DE")} %`;

const formatPixels = (pixels: number): string =>
  `${pixels.toLocaleString("de-DE", { maximumFractionDigits: 1 })} px`;

const KNOBS: {
  knob: keyof TiltShiftLook;
  label: string;
  step: number;
  format: (value: number) => string;
}[] = [
  { knob: "focus", label: "Lage", step: 0.01, format: formatPercent },
  {
    knob: "width",
    label: "Scharfer Streifen",
    step: 0.01,
    format: formatPercent,
  },
  { knob: "ramp", label: "Übergang", step: 0.01, format: formatPercent },
  { knob: "blur", label: "Unschärfe", step: 0.5, format: formatPixels },
];

/**
 * The ribbon under the miniature row: where the sharp strip sits (from the
 * top of the map), how tall it is, how far the blur takes to grow to full,
 * and how strong it gets. Shares are of the map's height.
 */
export const TiltShiftPanel = () => {
  const { look, setLook, resetLook } = useTiltShiftActions();

  return (
    <div
      className="relative w-[100vw] sm:w-[86vw] sm:max-w-[680px] md:max-w-[760px] shrink-0 bg-white rounded-[10px] px-4 py-2 shadow-lg"
      data-test-id="tilt-shift-panel"
    >
      <div className="flex items-start gap-3">
        <div className="grid min-w-0 grow grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {KNOBS.map(({ knob, label, step, format }) => {
            const [min, max] = TILT_SHIFT_LOOK_BOUNDS[knob];
            return (
              <label
                key={knob}
                className="m-0 grid grid-cols-[120px_minmax(0,1fr)_52px] items-center gap-3 text-sm text-gray-700"
              >
                <span>{label}</span>
                <Slider
                  min={min}
                  max={max}
                  step={step}
                  value={look[knob]}
                  onChange={(value: number) => setLook({ [knob]: value })}
                  tooltip={{ open: false }}
                  style={{ margin: 0 }}
                />
                <span className="text-right tabular-nums">
                  {format(look[knob])}
                </span>
              </label>
            );
          })}
        </div>
        <Tooltip title="Standardwerte wiederherstellen" placement="top">
          <button
            type="button"
            aria-label="Standardwerte wiederherstellen"
            onClick={resetLook}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-gray-600 hover:bg-black/5"
          >
            <FontAwesomeIcon icon={faRotateLeft} />
          </button>
        </Tooltip>
      </div>
    </div>
  );
};

export const TiltShiftInteractionPanel = () => <TiltShiftPanel />;
