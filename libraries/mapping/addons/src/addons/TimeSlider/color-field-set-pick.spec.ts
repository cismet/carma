import { describe, expect, it } from "vitest";

import { pickColorFieldSet } from "./color-field-set-pick";
import type { ColorFieldSet } from "./timeslider-actions";

const SETS: readonly ColorFieldSet[] = [
  { id: "ndvi", label: "NDVI", colorFields: ["farbe_ndvi_2021"] },
  { id: "msi", label: "MSI", colorFields: ["farbe_msi_2021"] },
];

const indexList = {
  type: "list",
  label: "Index",
  default: "ndvi",
  options: [
    { id: "ndvi", title: "NDVI" },
    { id: "msi", title: "MSI" },
  ],
  targets: {},
};

const colorList = {
  type: "list",
  label: "Farbschema",
  default: "a",
  options: [
    { id: "a", title: "A" },
    { id: "b", title: "B" },
  ],
  targets: {},
};

describe("pickColorFieldSet", () => {
  it("picks the set whose id the chosen option has", () => {
    expect(
      pickColorFieldSet(
        { dynamicStyling: [indexList], dynamicStylingSelection: { 0: "msi" } },
        "Index",
        SETS
      )
    ).toBe(1);
  });

  it("takes the list's default while nothing is chosen", () => {
    expect(
      pickColorFieldSet({ dynamicStyling: indexList }, "Index", SETS)
    ).toBe(0);
    expect(
      pickColorFieldSet(
        { dynamicStyling: { ...indexList, default: "msi" } },
        "Index",
        SETS
      )
    ).toBe(1);
  });

  it("is undefined when the series names no dropdown", () => {
    expect(
      pickColorFieldSet({ dynamicStyling: indexList }, undefined, SETS)
    ).toBeUndefined();
  });

  it("is undefined when the series has no sets", () => {
    expect(
      pickColorFieldSet({ dynamicStyling: indexList }, "Index", undefined)
    ).toBeUndefined();
    expect(
      pickColorFieldSet({ dynamicStyling: indexList }, "Index", [])
    ).toBeUndefined();
  });

  it("is undefined when the layer has no list of that label", () => {
    expect(
      pickColorFieldSet({ dynamicStyling: [colorList] }, "Index", SETS)
    ).toBeUndefined();
    expect(pickColorFieldSet({}, "Index", SETS)).toBeUndefined();
  });

  it("is undefined when no set has the chosen option's id", () => {
    expect(
      pickColorFieldSet(
        {
          dynamicStyling: {
            ...indexList,
            options: [...indexList.options, { id: "evi", title: "EVI" }],
          },
          dynamicStylingSelection: { 0: "evi" },
        },
        "Index",
        SETS
      )
    ).toBeUndefined();
  });

  it("numbers the selection over list and toggle configs only", () => {
    // the host's dropdown sync skips anything that is neither, so the
    // "Index" list is selection 1 here, not 2
    const layer = {
      dynamicStyling: [
        colorList,
        { type: "unknown", label: "skipped" },
        indexList,
      ],
      dynamicStylingSelection: { 0: "b", 1: "msi", 2: "ndvi" },
    };
    expect(pickColorFieldSet(layer, "Index", SETS)).toBe(1);
  });
});
