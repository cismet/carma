import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AddonProvider } from "@carma-mapping/contexts";
import type { LayerGroup, LayerStackEntry } from "@carma-mapping/layers";

import {
  COMPARE_STATE_DEFAULT,
  useComparingActions,
  type CompareDefinition,
} from "./comparing-actions";
import { collectLayers } from "./comparing-layers";
import { comparingWorkflow, seedCompareDefinition } from "./comparing-workflow";

const layer = (id: string) => ({ id, title: id, visible: true });

const stack = [
  {
    type: "group",
    id: "saved",
    title: "saved",
    visible: false,
    layers: [layer("a"), layer("b")],
  },
  layer("c"),
  layer("d"),
] as unknown as LayerStackEntry[];

describe("comparing workflow", () => {
  it("leaves the layers of a hidden group in that group", () => {
    const capture = comparingWorkflow.capture({
      snapshot: {
        compareState: {
          ...COMPARE_STATE_DEFAULT,
          isOn: true,
          assignments: { a: [0], b: [1], c: [0], d: [1] },
        },
      },
      stack,
    });
    expect(capture?.memberIds).toEqual(["c", "d"]);
  });

  it("does not offer the layers of a hidden group for assignment", () => {
    expect(collectLayers(stack, []).map(({ id }) => id)).toEqual(["c", "d"]);
  });

  it("drops malformed assignments", () => {
    const seed = (assignments: unknown) =>
      seedCompareDefinition({ mode: "swipe", panelCount: 2, assignments })
        ?.assignments;
    expect(seed({ a: null, b: 0, c: [0, 1, 7, -1, "1"] })).toEqual({
      c: [0, 1],
    });
    expect(seed("nonsense")).toBeUndefined();
  });

  it("drops the layout when the group is hidden and restores it when shown", () => {
    const definition: CompareDefinition = {
      mode: "swipe",
      orientation: "horizontal",
      panelCount: 2,
      assignments: { a: [0], b: [1] },
      spyglassRadius: 180,
    };
    const onDefinitionChange = vi.fn();
    let channel: ReturnType<typeof useComparingActions> | undefined;
    const Probe = () => {
      channel = useComparingActions();
      return null;
    };
    const { Engine } = comparingWorkflow;
    const ui = (active: boolean) => (
      <AddonProvider scopeKey="test">
        <Engine
          group={stack[0] as LayerGroup}
          definition={definition}
          active={active}
          onDefinitionChange={onDefinitionChange}
        />
        <Probe />
      </AddonProvider>
    );

    const { rerender } = render(ui(true));
    expect(channel?.isOn).toBe(true);
    expect(channel?.assignments).toEqual(definition.assignments);

    rerender(ui(false));
    expect(channel?.isOn).toBe(false);
    expect(channel?.assignments).toBeUndefined();

    rerender(ui(true));
    expect(channel?.isOn).toBe(true);
    expect(channel?.assignments).toEqual(definition.assignments);
    expect(onDefinitionChange).not.toHaveBeenCalled();
  });
});
