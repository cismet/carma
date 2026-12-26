import { z } from "zod";

import type { ApiFunctionDescription } from "@carma-api";

/**
 * The geoportal's measurements as API functions; the code is in
 * `measurement-functions.ts`. Data only, see `lib/addon-api.ts`.
 */

/** GeoJSON positions, `[lng, lat]` */
const position = z.array(z.number()).min(2);

const geometry = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Point"), coordinates: position }),
  z.object({
    type: z.literal("LineString"),
    coordinates: z.array(position).min(2),
  }),
  z.object({
    type: z.literal("Polygon"),
    coordinates: z.array(z.array(position).min(4)).min(1),
  }),
]);

const drawnMeasurement = z.object({
  id: z.string(),
  title: z.string().nullable(),
  geometry,
});

const measurements = z.object({
  drawn: z
    .array(drawnMeasurement)
    .describe("kept in the browser, oldest first"),
  saved: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      onMap: z.boolean(),
      geometries: z.array(geometry),
    })
  ),
  selectedId: z
    .string()
    .nullable()
    .describe("the drawn measurement the user has selected"),
});

export const measurementsApi = {
  list: {
    name: "measurements.list",
    title: "Measurements on the page",
    description:
      "What the user drew in measurement mode and what is saved under 'Meine Messungen', as geometries.",
    input: z.object({}),
    output: measurements,
    ai: true,
    readOnly: true,
  },
  add: {
    name: "measurements.add",
    title: "Draw a measurement",
    description:
      "Draws a measurement as if the user had, in measurement mode (the page switches to it).",
    input: z.object({
      geometry,
      title: z
        .string()
        .min(1)
        .optional()
        .describe("left out, it gets the next L1, F1 or P1"),
      fit: z.boolean().default(true).describe("move the map to it"),
    }),
    output: z.object({ id: z.string(), title: z.string().nullable() }),
    ai: true,
  },
  remove: {
    name: "measurements.remove",
    title: "Delete drawn measurements",
    description:
      "Deletes drawn measurements by title (L1, F2, ...) or id, or all of them, and returns how many. The user's own drawings go too: delete only what the user named or you drew. Saved measurements ('Meine Messungen') stay.",
    input: z
      .object({
        titles: z
          .array(z.string().min(1))
          .default([])
          .describe("titles or ids of the measurements"),
        all: z.boolean().default(false),
      })
      .refine(
        (input) => input.all || input.titles.length > 0,
        "give titles or all"
      ),
    output: z.object({ removed: z.number() }),
    ai: true,
  },
} as const satisfies Record<string, ApiFunctionDescription>;

export type MeasurementGeometry = z.output<typeof geometry>;
export type DrawnMeasurement = z.output<typeof drawnMeasurement>;
export type MeasurementsReport = z.output<typeof measurements>;
