import type { Meta, StoryObj } from "@storybook/react-vite";

import { DebuggingStory } from "./storyScenarios";
const meta: Meta = {
  title: "Map Navigation/Engine Switching",
  id: "mapping-mapframeworkswitcher",
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

export const Debugging: StoryObj = {
  name: "Debugging",
  render: () => <DebuggingStory />,
};
