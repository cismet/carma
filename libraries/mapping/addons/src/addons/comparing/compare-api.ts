import { z } from "zod";

import type { ApiFunctionDescription } from "@carma-api";

import { COMPARE_MODE, COMPARE_ORIENTATION, MAX_PANELS } from "./compare-modes";

/**
 * The layer comparison as API functions; the code is in
 * `compare-functions.ts`. Data only, see `lib/addon-api.ts`.
 */

const mode = z
  .enum(COMPARE_MODE)
  .describe(
    "swipe: panels side by side with a divider to drag; arena: windows of their own; spyglass: a lens to drag over the map, two panels only"
  );

const orientation = z
  .enum(COMPARE_ORIENTATION)
  .describe(
    "horizontal: next to each other, vertical: on top of each other; four panels are always 2 by 2"
  );

const panelCount = z.number().int().min(2).max(MAX_PANELS);

const panels = z
  .array(z.number().int().min(1).max(MAX_PANELS))
  .describe(
    "panels that show the layer, counted from 1 at the top left; in the spyglass 1 is the map around the lens and 2 the lens; empty: in none"
  );

const compareReport = z.object({
  enabled: z.boolean(),
  mode,
  orientation,
  panelCount,
  layers: z
    .array(
      z.object({
        layerId: z.string(),
        title: z.string(),
        background: z.boolean().describe("the base map"),
        visible: z.boolean(),
        panels,
      })
    )
    .describe("bottom first; empty while the comparison is off"),
});

export const compareApi = {
  getState: {
    name: "compare.getState",
    title: "The layer comparison",
    description:
      "Whether layers are being compared, how, and which layer is in which panel.",
    input: z.object({}),
    output: compareReport,
    ai: true,
    readOnly: true,
  },
  set: {
    name: "compare.set",
    title: "Compare layers",
    description:
      "Switches the comparison on or off and says how: mode, direction, number of panels, which layer is in which panel. It needs two layers on the map, the base map counts. Without layers the topmost ones get a panel each and the rest is in all of them. What is left out stays as it is.",
    input: z.object({
      enabled: z.boolean().optional(),
      mode: mode.optional(),
      orientation: orientation.optional(),
      panelCount: panelCount
        .optional()
        .describe(
          "left out, as many as layers names, or as many as there are layers to compare"
        ),
      layers: z
        .array(
          z.object({
            layerId: z
              .string()
              .min(1)
              .describe("as compare.getState or mapping2D.getLayerIDs give it"),
            panels,
          })
        )
        .optional()
        .describe("only while the comparison is on; others keep their panels"),
    }),
    output: compareReport,
    ai: true,
  },
} as const satisfies Record<string, ApiFunctionDescription>;

export type CompareReport = z.output<typeof compareReport>;
