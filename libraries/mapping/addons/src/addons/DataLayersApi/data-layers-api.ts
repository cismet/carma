import { z } from "zod";

import type { ApiFunctionDescription } from "@carma-api";

/**
 * Layers made on the spot from a style with its data inline, as API functions;
 * the code is in `data-layer-functions.ts`. Data only, see `lib/addon-api.ts`.
 */

const dataLayer = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  style: z
    .record(z.string(), z.unknown())
    .describe(
      "MapLibre style with its own sources; metadata.carmaConf carries the info box mapping and the layer info the geoportal reads"
    ),
  legend: z.string().optional().describe("the legend image as a data URL"),
  bbox: z
    .tuple([z.number(), z.number(), z.number(), z.number()])
    .describe("[west, south, east, north], WGS84"),
});

export const dataLayersApi = {
  add: {
    name: "dataLayers.add",
    title: "Put an own layer on the map",
    description:
      "Adds a finished MapLibre style with its data inline as a layer of its own, in place of one with the same id.",
    input: dataLayer.extend({
      fit: z
        .boolean()
        .default(true)
        .describe("move the map so that the whole layer is in view"),
    }),
    output: z.object({ layerId: z.string(), replaced: z.boolean() }),
    ai: true,
  },
  remove: {
    name: "dataLayers.remove",
    title: "Remove an own layer",
    description:
      "Takes a layer made with dataLayers.add off the map and closes its info box.",
    input: z.object({
      layerId: z.string().min(1).describe("the id dataLayers.add returned"),
    }),
    output: z.null().describe("nothing; the call has been carried out"),
    ai: true,
  },
} as const satisfies Record<string, ApiFunctionDescription>;

/**
 * A data layer as the geoportal takes it. The info box texts, the legend and
 * the charts on the map are part of the style, so the layer looks the same
 * after a reload, in a share link and on a page without this addon.
 */
export type DataLayer = z.output<typeof dataLayer>;
