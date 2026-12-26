import { describe, expect, it } from "vitest";

import { layerVisibilityAction } from "./layer-visibility-action";

const state = {
  mapping: {
    layers: [
      { id: "row-of-the-app", visible: true, permanent: true },
      { id: "row-of-the-visitor", visible: true },
    ],
  },
};

describe("layerVisibilityAction", () => {
  it("writes the visibility of a visitor's layer onto its stack entry", () => {
    expect(layerVisibilityAction(state, "row-of-the-visitor", false)).toEqual({
      type: "mapping/changeVisibility",
      payload: { id: "row-of-the-visitor", visible: false },
    });
  });

  it("hides and shows a permanent row through its own hidden state", () => {
    expect(layerVisibilityAction(state, "row-of-the-app", false)).toEqual({
      type: "mapping/setPermanentLayerHidden",
      payload: { id: "row-of-the-app", hidden: true },
    });
    expect(layerVisibilityAction(state, "row-of-the-app", true)).toEqual({
      type: "mapping/setPermanentLayerHidden",
      payload: { id: "row-of-the-app", hidden: false },
    });
  });
});
