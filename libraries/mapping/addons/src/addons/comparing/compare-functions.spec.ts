import { afterEach, describe, expect, it } from "vitest";

import { carma, registerApiFunctions } from "@carma-api";

import type { AddonControl } from "../../lib/addon-control";
import { createCompareFunctions } from "./compare-functions";
import type { CompareAssignments } from "./comparing-actions";
import type { CompareMode, CompareOrientation } from "./compare-modes";

let remove: (() => void) | undefined;

afterEach(() => {
  remove?.();
});

const LAYERS = [
  { key: "stadtplan", title: "Stadtplan", isBackground: true, visible: true },
  { key: "luftbild-2020", title: "2020", isBackground: false, visible: true },
  { key: "luftbild-2024", title: "2024", isBackground: false, visible: true },
];

const registerCompare = () => {
  const state = {
    isOn: false,
    mode: "swipe" as CompareMode,
    orientation: "horizontal" as CompareOrientation,
    panelCount: 2,
    assignments: undefined as CompareAssignments | undefined,
    assignmentsPanelCount: undefined as number | undefined,
  };
  // the panels are handed out a render after something moved
  const seed = () => {
    setTimeout(() => {
      if (state.isOn && state.assignmentsPanelCount !== state.panelCount) {
        state.assignments = {
          stadtplan: [0, 1],
          "luftbild-2020": [0],
          "luftbild-2024": [1],
        };
        state.assignmentsPanelCount = state.panelCount;
      }
    }, 50);
  };
  const switched: unknown[][] = [];
  const addons: AddonControl = {
    rows: () => [],
    set: (...args) => {
      switched.push(args);
      return {
        ok: true,
        needs: [],
        row: {
          kind: "compareSwipe",
          name: "",
          description: "",
          declared: false,
          mounted: true,
        },
      };
    },
  };
  remove = registerApiFunctions(
    createCompareFunctions({
      comparing: () => ({
        ...state,
        setOn: (next) => {
          state.isOn = next;
          seed();
        },
        setMode: (next) => {
          state.mode = next;
        },
        setOrientation: (next) => {
          state.orientation = next;
        },
        setPanelCount: (next) => {
          state.panelCount = next;
          seed();
        },
        setAssignments: (next, panelCount) => {
          state.assignments = next;
          state.assignmentsPanelCount = panelCount;
        },
      }),
      layers: () => (state.isOn ? LAYERS : []),
      addons: () => addons,
      hasMap: () => true,
    })
  );
  return { state, switched };
};

describe("compare.set", () => {
  it("switches on, with the addon of the mode, and says who is where", async () => {
    const { switched } = registerCompare();
    await expect(
      carma.call("compare.set", { enabled: true, mode: "spyglass" })
    ).resolves.toMatchObject({
      enabled: true,
      mode: "spyglass",
      panelCount: 2,
      layers: [
        { layerId: "stadtplan", background: true, panels: [1, 2] },
        { layerId: "luftbild-2020", panels: [1] },
        { layerId: "luftbild-2024", panels: [2] },
      ],
    });
    expect(switched).toEqual([["compareSpyglass", true, {}]]);
  });

  it("switches off again what it switched on for a mode", async () => {
    const { switched } = registerCompare();
    await carma.call("compare.set", { enabled: true, mode: "spyglass" });
    await carma.call("compare.set", { mode: "swipe" });
    await carma.call("compare.set", { enabled: false });
    expect(switched).toEqual([
      ["compareSpyglass", true, {}],
      ["compareSpyglass", false],
      ["compareSwipe", true, {}],
      ["compareSwipe", false],
    ]);
  });

  it("puts the named layers where they are wanted, the others stay", async () => {
    registerCompare();
    await expect(
      carma.call("compare.set", {
        enabled: true,
        layers: [
          { layerId: "luftbild-2020", panels: [2] },
          { layerId: "luftbild-2024", panels: [1] },
        ],
      })
    ).resolves.toMatchObject({
      layers: [{ panels: [1, 2] }, { panels: [2] }, { panels: [1] }],
    });
  });

  it("refuses what cannot be shown before anything moves", async () => {
    const { state, switched } = registerCompare();
    const before = { ...state };
    await expect(
      carma.call("compare.set", {
        enabled: true,
        mode: "spyglass",
        panelCount: 3,
      })
    ).rejects.toThrow("spyglass has 2 panels, not 3");
    await expect(
      carma.call("compare.set", {
        enabled: true,
        panelCount: 2,
        layers: [{ layerId: "stadtplan", panels: [3] }],
      })
    ).rejects.toThrow("there is no panel 3 among 2");
    await expect(
      carma.call("compare.set", {
        layers: [{ layerId: "stadtplan", panels: [1] }],
      })
    ).rejects.toThrow("give enabled: true");
    expect(state).toEqual(before);
    expect(switched).toEqual([]);
  });

  it("names the layers there are for one there is not", async () => {
    registerCompare();
    await expect(
      carma.call("compare.set", {
        enabled: true,
        layers: [{ layerId: "luftbild-1928", panels: [1] }],
      })
    ).rejects.toThrow(
      'layer "luftbild-1928" cannot be compared; there are stadtplan, luftbild-2020, luftbild-2024'
    );
  });
});
