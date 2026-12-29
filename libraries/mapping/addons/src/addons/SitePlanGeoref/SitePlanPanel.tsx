import { Slider } from "antd";

import { useAddonState } from "../../lib/AddonStateContext";

/** The ribbon under the site plan's row: how much of the map shows through. */
export const SitePlanInteractionPanel = () => {
  const [selection, setSelection] = useAddonState("sitePlanGeoref");
  if (!selection) {
    return null;
  }
  return (
    <div
      className="relative w-[100vw] sm:w-[86vw] sm:max-w-[680px] md:max-w-[760px] shrink-0 bg-white rounded-[10px] px-4 py-2 shadow-lg"
      data-test-id="site-plan-panel"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)_48px] items-center gap-3 text-sm text-gray-700">
        <span>Deckkraft</span>
        <Slider
          // antd hands it on to rc-slider, its own types leave it out
          {...{ ariaLabelForHandle: "Deckkraft" }}
          min={0}
          max={1}
          step={0.01}
          value={selection.opacity}
          onChange={(opacity: number) =>
            setSelection((previous) =>
              previous ? { ...previous, opacity } : null
            )
          }
          tooltip={{ open: false }}
          style={{ margin: 0 }}
        />
        <span className="text-right tabular-nums">
          {`${Math.round(selection.opacity * 100)} %`}
        </span>
      </div>
    </div>
  );
};
