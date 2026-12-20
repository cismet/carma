import type { Meta, StoryObj } from "@storybook/react-vite";

import {
  measurementStoryArgTypes,
  measurementStoryDefaultArgs,
} from "../measurement-story-harness";
import {
  playAddMeasurements,
  playOpenMoveGizmo,
  playReplayCreate,
  renderToolStory,
  toolStoryHiddenControls,
  type ToolStoryArgs,
} from "./tool-story";

/** Label: a text pill anchored at a point. */

const meta = {
  title: "Mapping/Annotations/Tools/Label",
  id: "mapping-annotations-tools-label",
  render: renderToolStory,
  parameters: {
    layout: "fullscreen",
    ...toolStoryHiddenControls,
    docs: {
      description: { component: "Label: a text pill anchored at a point." },
    },
  },
  args: {
    ...measurementStoryDefaultArgs,
    annotationIds: ["scene-label-9"],
    focusAnnotationId: "scene-label-9",
    view: { pitch: 35 },
    state: { kind: "committed" },
  },
  argTypes: measurementStoryArgTypes,
} satisfies Meta<ToolStoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** On the map, nothing selected. */
export const Committed: Story = {};

/** Selected: highlight, node handles and the info box. */
export const Selected: Story = {
  args: { state: { kind: "selected" } },
};

/** The move gizmo on the label anchor: height arrows, horizontal disc, surface drag. */
export const Editing: Story = {
  args: { state: { kind: "editing" }, editNodeIndex: 0 },
  play: playOpenMoveGizmo,
};

/**
 * Made through carma.annotations: one click, and the text prompt answered
 * with the label's text as the user would type it.
 */
export const ReplayCreate: Story = {
  args: {
    state: { kind: "empty" },
    replayToolId: "label",
    replayText: "Rathaus Barmen",
  },
  play: playReplayCreate,
};

/** Added through carma.annotations from the measurement export. */
export const AddMeasurement: Story = {
  args: { state: { kind: "empty" } },
  play: playAddMeasurements,
};
