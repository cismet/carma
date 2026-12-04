import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import { AddonProvider } from "@carma-mapping/contexts";

import { useAddonState } from "../../lib/AddonStateContext";
import {
  type TimeSeriesDefinition,
  type TimeSliderState,
  useTimeSeriesLauncher,
  useTimeSliderActions,
} from "./timeslider-actions";

const YEARS = ["2021", "2022", "2023", "2024"];

/** two colourings of the same crowns; MSI has one year less */
const SERIES: TimeSeriesDefinition = {
  title: "Vitalität",
  wmsUrl: "",
  layers: [],
  styles: "",
  colorFields: YEARS.map((year) => `farbe_${year}`),
  labels: YEARS,
  colorFieldSets: [
    {
      id: "ndvi",
      label: "NDVI",
      colorFields: YEARS.map((year) => `farbe_ndvi_${year}`),
      labels: YEARS.map((year) => `NDVI ${year}`),
    },
    {
      id: "msi",
      label: "MSI",
      colorFields: YEARS.slice(0, 3).map((year) => `farbe_msi_${year}`),
    },
  ],
};

const handle: {
  launcher?: ReturnType<typeof useTimeSeriesLauncher>;
  actions?: ReturnType<typeof useTimeSliderActions>;
  series?: TimeSliderState;
} = {};

const Probe = () => {
  handle.launcher = useTimeSeriesLauncher();
  handle.actions = useTimeSliderActions();
  handle.series = useAddonState("timeSeries")[0];
  return null;
};

/** the same list every render, which keeps the provider's state */
const NO_ADDONS: unknown[] = [];

const mount = () =>
  render(
    <AddonProvider addons={NO_ADDONS}>
      <Probe />
    </AddonProvider>
  );

const launch = (def: TimeSeriesDefinition) =>
  act(() => {
    handle.launcher?.startSeries(def);
  });

const actions = () => {
  if (!handle.actions) throw new Error("probe not mounted");
  return handle.actions;
};

describe("time series with colour field sets", () => {
  afterEach(() => {
    cleanup();
    delete handle.launcher;
    delete handle.actions;
    delete handle.series;
  });

  it("launches with the first set's fields and labels", () => {
    mount();
    launch(SERIES);
    expect(actions().colorFieldSetIndex).toBe(0);
    expect(actions().colorFields).toEqual(
      SERIES.colorFieldSets?.[0].colorFields
    );
    expect(actions().labels).toEqual(SERIES.colorFieldSets?.[0].labels);
    expect(actions().baseColorFields).toEqual(SERIES.colorFields);
  });

  it("launches with the picked set, on the series' labels when it has none", () => {
    mount();
    launch({ ...SERIES, colorFieldSet: 1 });
    const { colorFieldSetIndex, colorFields, labels, max, stepsPerUnit } =
      actions();
    expect(colorFieldSetIndex).toBe(1);
    expect(colorFields).toEqual(SERIES.colorFieldSets?.[1].colorFields);
    expect(labels).toEqual(YEARS);
    // three MSI years, not the four of the series' own fields
    expect(max).toBe(2 * stepsPerUnit);
  });

  it("starts on initialColorFieldSet when the dropdown picks nothing", () => {
    mount();
    launch({ ...SERIES, initialColorFieldSet: 1 });
    expect(actions().colorFieldSetIndex).toBe(1);
  });

  it("switches the set of a running series and keeps its step", () => {
    mount();
    launch(SERIES);
    const unit = actions().stepsPerUnit;
    act(() => actions().setValue(1 * unit));
    launch({ ...SERIES, colorFieldSet: 1 });
    expect(actions().colorFieldSetIndex).toBe(1);
    expect(actions().colorFields).toEqual(
      SERIES.colorFieldSets?.[1].colorFields
    );
    expect(actions().value).toBe(1 * unit);
    expect(actions().max).toBe(2 * unit);
  });

  it("clamps the step when the new set has fewer of them", () => {
    mount();
    launch(SERIES);
    const unit = actions().stepsPerUnit;
    act(() => actions().setValue(3 * unit));
    launch({ ...SERIES, colorFieldSet: 1 });
    expect(actions().max).toBe(2 * unit);
    expect(actions().value).toBe(2 * unit);
    expect(actions().stepIndex).toBe(2);
  });

  it("keeps the set when the same series is launched again", () => {
    mount();
    launch({ ...SERIES, colorFieldSet: 1 });
    const running = handle.series;
    // a relaunch without a pick, e.g. the layer's eye going on again
    launch(SERIES);
    expect(actions().colorFieldSetIndex).toBe(1);
    // the same pick again changes nothing at all
    const picked = { ...SERIES, colorFieldSet: 1 };
    launch(picked);
    const settled = handle.series;
    launch(picked);
    expect(handle.series).toBe(settled);
    expect(running?.colorFieldSetIndex).toBe(1);
  });
});
