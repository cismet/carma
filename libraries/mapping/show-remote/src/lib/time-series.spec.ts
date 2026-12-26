import type { MappingConfig } from "@carma-api";

import {
  clockStep,
  enteredSeriesClock,
  findSceneSeries,
  isTimeSeriesControl,
  planSeriesApply,
  seriesControlOf,
  type SceneSeries,
} from "./time-series";

const LAYERS = ["s:a", "s:b", "s:c", "s:d", "s:e"];
const LABELS = ["5m", "10m", "15m", "20m", "25m"];

const seriesTool = (extra: Record<string, unknown> = {}) => ({
  addon: "timeSlider",
  config: {
    title: "T50",
    wmsUrl: "https://wms.example/geoserver/wms?SERVICE=WMS",
    styles: "starkregen:depth",
    layers: LAYERS,
    labels: LABELS,
    initialStep: 2,
    ...extra,
  },
});

const scene = (...layers: MappingConfig["layers"]): MappingConfig => ({
  layers,
});

describe("findSceneSeries", () => {
  it("reads the series a style layer launches", () => {
    const series = findSceneSeries(
      scene({ id: "base" }, { id: "t50", tools: [seriesTool()] })
    );
    expect(series).toMatchObject({
      title: "T50",
      labels: LABELS,
      stepCount: 5,
      initialStep: 2,
      autoplay: false,
      // 60 ms per sub-step, 20 sub-steps per step
      stepMs: 1200,
    });
  });

  it("reads a vector series: one stop per colour field, no WMS layers", () => {
    const colorFields = [
      "farbe_ndvi_2021",
      "farbe_ndvi_2022",
      "farbe_msi_2021",
    ];
    const series = findSceneSeries(
      scene({
        id: "trees",
        tools: [
          {
            addon: "timeSlider",
            config: {
              title: "Vitalität",
              colorFields,
              labels: ["NDVI 2021", "NDVI 2022", "MSI 2021"],
              initialStep: 1,
            },
          },
        ],
      })
    );
    expect(series).toMatchObject({
      title: "Vitalität",
      labels: ["NDVI 2021", "NDVI 2022", "MSI 2021"],
      stepCount: 3,
      initialStep: 1,
    });
  });

  it("reads a vector series with colour sets: steps and labels of the set it starts with", () => {
    const series = findSceneSeries(
      scene({
        id: "trees",
        tools: [
          {
            addon: "timeSlider",
            config: {
              title: "Vitalität",
              labels: ["2021", "2022", "2023"],
              colorFieldSets: [
                {
                  label: "NDVI",
                  colorFields: [
                    "farbe_ndvi_2021",
                    "farbe_ndvi_2022",
                    "farbe_ndvi_2023",
                  ],
                },
                {
                  label: "MSI",
                  colorFields: ["farbe_msi_2022", "farbe_msi_2023"],
                  labels: ["2022", "2023"],
                },
              ],
              initialColorFieldSet: 1,
              initialStep: 1,
            },
          },
        ],
      })
    );
    expect(series).toMatchObject({
      title: "Vitalität",
      labels: ["2022", "2023"],
      stepCount: 2,
      initialStep: 1,
    });
  });

  it("does not take a vector config without colour fields for a WMS series", () => {
    const series = findSceneSeries(
      scene({
        id: "trees",
        tools: [
          { addon: "timeSlider", config: { colorFields: [], labels: [] } },
        ],
      })
    );
    expect(series).toBeNull();
  });

  it("takes autoplay and the pacing from the config, in either entry form", () => {
    const series = findSceneSeries(
      scene({
        id: "t50",
        tools: [
          {
            kind: "timeSlider",
            config: {
              ...seriesTool().config,
              autoplay: true,
              intermediateValuesCount: 10,
              playIntervalMs: 50,
            },
          },
        ],
      })
    );
    expect(series?.autoplay).toBe(true);
    expect(series?.stepMs).toBe(500);
  });

  it("lets the topmost complete series win and skips the series' own row", () => {
    const series = findSceneSeries(
      scene(
        { id: "lower", tools: [seriesTool({ title: "lower" })] },
        { id: "upper", tools: [seriesTool({ title: "upper" })] },
        { id: "broken", tools: [seriesTool({ title: "broken", layers: [] })] },
        { id: "__timeSlider__", tools: [seriesTool({ title: "row" })] }
      )
    );
    expect(series?.title).toBe("upper");
  });

  it("finds nothing without a launching layer", () => {
    expect(findSceneSeries(undefined)).toBeNull();
    expect(findSceneSeries(scene({ id: "a", tools: ["zoomToExtent"] }))).toBe(
      null
    );
  });

  it("gives the same series the same key in any scene", () => {
    const a = findSceneSeries(scene({ id: "x", tools: [seriesTool()] }));
    const b = findSceneSeries(
      scene({ id: "y", opacity: 0.5, tools: [seriesTool({ opacity: 0.4 })] })
    );
    const other = findSceneSeries(
      scene({ id: "x", tools: [seriesTool({ layers: ["s:z"] })] })
    );
    expect(a?.key).toBe(b?.key);
    expect(a?.key).not.toBe(other?.key);
  });
});

describe("clockStep", () => {
  const series = { stepCount: 5, stepMs: 1000 } as SceneSeries;

  it("stays on its step while paused", () => {
    expect(
      clockStep({ step: 3, playing: false, since: 0 }, series, 99_000)
    ).toBe(3);
  });

  it("advances one step per step duration while playing", () => {
    const clock = { step: 1, playing: true, since: 10_000 };
    expect(clockStep(clock, series, 10_400)).toBe(1);
    expect(clockStep(clock, series, 12_000)).toBe(3);
  });

  it("starts over after the last step, as the display does", () => {
    // four steps from the first to the last, then back to the first
    const clock = { step: 0, playing: true, since: 0 };
    expect(clockStep(clock, series, 4_000)).toBe(0);
    expect(clockStep(clock, series, 3_800)).toBe(4);
    expect(clockStep(clock, series, 5_000)).toBe(1);
  });

  it("keeps a step inside the series", () => {
    expect(clockStep({ step: 9, playing: false, since: 0 }, series, 0)).toBe(4);
  });
});

describe("enteredSeriesClock", () => {
  const series = {
    key: "t50",
    stepCount: 24,
    initialStep: 0,
    autoplay: true,
  };

  it("starts a series that was not the last one on as its layer says", () => {
    expect(enteredSeriesClock(series, null, 500)).toEqual({
      clock: { step: 0, playing: true, since: 500 },
      touched: false,
    });
    expect(
      enteredSeriesClock(series, { key: "t100", step: 9 }, 500).clock.step
    ).toBe(0);
  });

  it("continues a re-entered series where the display left it, and leaves the display to it", () => {
    expect(
      enteredSeriesClock(series, { key: "t50", step: 13 }, 500, "continue")
    ).toEqual({
      clock: { step: 13, playing: true, since: 500 },
      touched: false,
    });
  });

  it("puts both back on the first step when set to restart", () => {
    expect(
      enteredSeriesClock(series, { key: "t50", step: 13 }, 500, "restart")
    ).toEqual({
      clock: { step: 0, playing: true, since: 500, seekAt: 500 },
      touched: true,
    });
  });

  it("restarts on the very first step, not where the layer starts the first time", () => {
    expect(
      enteredSeriesClock(
        { ...series, initialStep: 2 },
        { key: "t50", step: 13 },
        500,
        "restart"
      ).clock.step
    ).toBe(0);
  });
});

describe("seriesControlOf", () => {
  it("writes where the clock is now, and the seek it last made", () => {
    const series = { stepCount: 5, stepMs: 1000 } as SceneSeries;
    expect(
      seriesControlOf(
        { step: 1, playing: true, since: 0, seekAt: 7 },
        series,
        2_000
      )
    ).toEqual({ step: 3, playing: true, seekAt: 7 });
  });
});

describe("isTimeSeriesControl", () => {
  it("takes a complete entry, with or without a seek", () => {
    expect(isTimeSeriesControl({ step: 2, playing: true })).toBe(true);
    expect(isTimeSeriesControl({ step: 0, playing: false, seekAt: 5 })).toBe(
      true
    );
  });

  it("refuses malformed entries", () => {
    expect(isTimeSeriesControl({ step: -1, playing: true })).toBe(false);
    expect(isTimeSeriesControl({ step: 1.5, playing: true })).toBe(false);
    expect(isTimeSeriesControl({ step: 1, playing: "yes" })).toBe(false);
    expect(isTimeSeriesControl({ step: 1, playing: true, seekAt: "x" })).toBe(
      false
    );
    expect(isTimeSeriesControl(null)).toBe(false);
  });
});

describe("planSeriesApply", () => {
  it("takes over step and play state on the first apply", () => {
    expect(planSeriesApply(null, { step: 4, playing: true })).toEqual({
      seekTo: 4,
      play: true,
    });
  });

  it("does nothing when the same entry comes again", () => {
    expect(
      planSeriesApply(
        { seekAt: 3, playing: true },
        { step: 9, playing: true, seekAt: 3 }
      )
    ).toEqual({});
  });

  it("jumps only on a new seek, so a running animation is not pulled back", () => {
    expect(
      planSeriesApply(
        { seekAt: 3, playing: true },
        { step: 6, playing: true, seekAt: 4 }
      )
    ).toEqual({ seekTo: 6 });
  });

  it("pauses where the display is, without a jump", () => {
    expect(
      planSeriesApply(
        { seekAt: 3, playing: true },
        { step: 6, playing: false, seekAt: 3 }
      )
    ).toEqual({ play: false });
  });
});
