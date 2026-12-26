import { z } from "zod";

import type { ApiFunctionDescription } from "@carma-api";

/**
 * The flood as API functions; the code is in `flood-functions.ts`. Data only,
 * see `lib/addon-api.ts`.
 */

const height = z
  .number()
  .describe("metres above sea level (DHHN2016), not a depth");

const floodReport = z.object({
  enabled: z.boolean().describe("the water is on the map"),
  title: z.string(),
  level: height.nullable().describe("null until the ground has been read"),
  ground: z
    .object({ min: height, max: height })
    .nullable()
    .describe(
      "lowest and highest ground in view, which the level stays between; a depth is the level minus the ground at that place"
    ),
  opacity: z.number(),
  loading: z.boolean().describe("ground is still being read"),
});

export const floodApi = {
  getState: {
    name: "floodSimulation.getState",
    title: "The flood on the map",
    description:
      "Whether the flood is on, its water level and the heights of the ground in view.",
    input: z.object({}),
    output: floodReport,
    ai: true,
    readOnly: true,
  },
  set: {
    name: "floodSimulation.set",
    title: "Switch the flood and set its level",
    description:
      "Floods the terrain up to a level, one height for the whole map, without flow or buildings holding it back: a picture of what lies lower, not a forecast. Switched on without a level it starts two metres above the lowest ground in view. Answers once the ground is read. What is left out stays as it is.",
    input: z.object({
      enabled: z.boolean().optional(),
      level: height
        .optional()
        .describe(
          "metres above sea level (DHHN2016), in steps of 0.1; held between the lowest and the highest ground in view"
        ),
      opacity: z.number().min(0).max(1).optional(),
    }),
    output: floodReport,
    ai: true,
  },
} as const satisfies Record<string, ApiFunctionDescription>;

export type FloodReport = z.output<typeof floodReport>;
