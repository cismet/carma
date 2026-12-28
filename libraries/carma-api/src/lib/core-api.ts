import { z } from "zod";

import { defineApiFunction, type ApiCalls, type ApiFunction } from "./api";
import { config, hasConfigAdapter } from "./config";
import {
  hasFeatureSelector2D,
  hasLayerFunction,
  hasMapAdapter,
  mapping2D,
  mapping3D,
  type MapLayersAdapter,
} from "./mapping";

/*
 * Descriptions of the API functions the page offers without any addon: the
 * ones the AI bridge has used so far. They call the existing facades, so
 * `carma.mapping2D.flyTo(lat, lng)` and `carma.call("mapping2D.flyTo",
 * { lat, lng })` do the same.
 */

const lat = z.number().min(-90).max(90).describe("latitude, WGS84 degrees");
const lng = z.number().min(-180).max(180).describe("longitude, WGS84 degrees");
const zoom = z
  .number()
  .min(0)
  .max(24)
  .describe(
    "map zoom; 18 shows a few houses, 16 a street, 14 a district, 12 a whole city"
  );
const layerId = z
  .string()
  .min(1)
  .describe("catalog id of a layer, as mapping2D.getLayerIDs lists them");

const noInput = z.object({});
const done = z.null().describe("nothing; the call has been carried out");

const position2D = z.object({
  lat: z.number(),
  lng: z.number(),
  zoom: z.number(),
});

const backgroundLayerInfo = z.object({
  id: z.string().describe("what mapping2D.setBackgroundLayer takes"),
  title: z.string(),
  group: z.string().describe('base map group, e.g. "karte" or "luftbild"'),
});

const featureSelection = z.object({
  clicked: z.object({ lat: z.number(), lng: z.number() }),
  layerId: z
    .string()
    .nullable()
    .describe(
      "catalog id of the selected object's layer, when the page could tell"
    ),
  selected: z
    .object({
      header: z.string().optional(),
      title: z.string(),
      subtitle: z.string().optional(),
      properties: z.record(z.string(), z.unknown()).optional(),
    })
    .nullable()
    .describe(
      "what the info box shows; null when nothing was selected in time"
    ),
  more: z
    .number()
    .describe("further entries the info box offers for the same click"),
});

const mappingConfigLayer = z.looseObject({
  id: z.string(),
  title: z.string().optional(),
  layerType: z.string().optional(),
  visible: z.boolean().optional(),
  opacity: z.number().optional(),
});

const mappingConfig = z.looseObject({
  layers: z.array(mappingConfigLayer).describe("bottom first"),
  backgroundLayer: z
    .looseObject({
      selectedLayerId: z.string(),
      visible: z.boolean().optional(),
      opacity: z.number().optional(),
    })
    .optional(),
  catalogLayerIds: z.array(z.string()).optional(),
});

const onMap = { isAvailable: hasMapAdapter, ai: true } as const;
/** for a function the app's layer list has to carry out */
const onLayers = (name: keyof MapLayersAdapter) =>
  ({ isAvailable: () => hasLayerFunction(name), ai: true } as const);

export const mapping2DApi = [
  defineApiFunction({
    name: "mapping2D.getPosition",
    title: "Where the map is",
    description: "The centre and zoom of the map. Null while there is no map.",
    input: noInput,
    output: position2D.nullable(),
    ...onMap,
    readOnly: true,
    run: () => mapping2D.getPosition(),
  }),
  defineApiFunction({
    name: "mapping2D.flyTo",
    title: "Fly the map to a point",
    description:
      "Moves the map to a point, animated, and answers when it has arrived. Without zoom it goes to zoom 18.",
    input: z.object({ lat, lng, zoom: zoom.optional() }),
    output: done,
    ...onMap,
    run: async ({ lat, lng, zoom }) => {
      mapping2D.flyTo(lat, lng, zoom);
      await mapping2D.whenStill();
      return null;
    },
  }),
  defineApiFunction({
    name: "mapping2D.fitBounds",
    title: "Fit the map to an area",
    description:
      "Moves and zooms the map so the box from (minLng, minLat) to (maxLng, maxLat) fills the view, and answers when it has arrived. False when the page could not do it.",
    input: z.object({
      minLng: lng,
      minLat: lat,
      maxLng: lng,
      maxLat: lat,
      padding: z
        .number()
        .min(0)
        .optional()
        .describe("space around the box, in screen pixels"),
    }),
    output: z.boolean(),
    ...onMap,
    run: async ({ minLng, minLat, maxLng, maxLat, padding }) => {
      const fits = mapping2D.fitBounds(minLng, minLat, maxLng, maxLat, padding);
      await mapping2D.whenStill();
      return fits;
    },
  }),
  defineApiFunction({
    name: "mapping2D.getLayerIDs",
    title: "Layers on the map",
    description: "The catalog ids of the layers on the map, bottom first.",
    input: noInput,
    output: z.array(z.string()),
    ...onLayers("getLayerIDs"),
    readOnly: true,
    run: () => mapping2D.getLayerIDs(),
  }),
  defineApiFunction({
    name: "mapping2D.hasLayer",
    title: "Is a layer on the map",
    description:
      "Whether the layer is on the map, shown or hidden. A layer that is not on the map can be added with mapping2D.addLayer.",
    input: z.object({ layerId }),
    output: z.boolean(),
    ...onLayers("hasLayer"),
    readOnly: true,
    run: ({ layerId }) => mapping2D.hasLayer(layerId),
  }),
  defineApiFunction({
    name: "mapping2D.addLayer",
    title: "Add a layer",
    description:
      "Adds a layer from the catalog to the map, on top. False when it is on the map already or the catalog has no such layer.",
    input: z.object({
      layerId: z.string().min(1).describe("catalog id of the layer"),
    }),
    output: z.boolean(),
    ...onLayers("addLayer"),
    run: ({ layerId }) => mapping2D.addLayer(layerId),
  }),
  defineApiFunction({
    name: "mapping2D.removeLayer",
    title: "Remove a layer",
    description: "Takes a layer off the map. False when it was not on the map.",
    input: z.object({ layerId }),
    output: z.boolean(),
    ...onLayers("removeLayer"),
    run: ({ layerId }) => mapping2D.removeLayer(layerId),
  }),
  defineApiFunction({
    name: "mapping2D.getLayerVisibility",
    title: "Is a layer shown",
    description:
      "Whether a layer on the map is shown. Null when it is not on the map.",
    input: z.object({ layerId }),
    output: z.boolean().nullable(),
    ...onLayers("getLayerVisibility"),
    readOnly: true,
    run: ({ layerId }) => mapping2D.getLayerVisibility(layerId),
  }),
  defineApiFunction({
    name: "mapping2D.setLayerVisibility",
    title: "Show or hide a layer",
    description:
      "Shows or hides a layer that is on the map, keeping its place in the list. False when it is not on the map.",
    input: z.object({ layerId, visible: z.boolean() }),
    output: z.boolean(),
    ...onLayers("setLayerVisibility"),
    // the facade answers true for a layer that is not on the map, too
    run: ({ layerId, visible }) =>
      mapping2D.hasLayer(layerId) &&
      mapping2D.setLayerVisibility(layerId, visible),
  }),
  defineApiFunction({
    name: "mapping2D.getBackgroundLayers",
    title: "Base maps on offer",
    description:
      "The base maps the page can switch to. Their ids go into mapping2D.setBackgroundLayer.",
    input: noInput,
    output: z.array(backgroundLayerInfo),
    ...onLayers("getBackgroundLayers"),
    readOnly: true,
    run: () => mapping2D.getBackgroundLayers(),
  }),
  defineApiFunction({
    name: "mapping2D.setBackgroundLayer",
    title: "Switch the base map",
    description:
      "Switches the base map. False when the page has no base map with that id.",
    input: z.object({
      id: z
        .string()
        .min(1)
        .describe("a base map id from mapping2D.getBackgroundLayers"),
    }),
    output: z.boolean(),
    ...onLayers("setBackgroundLayer"),
    run: ({ id }) => mapping2D.setBackgroundLayer(id),
  }),
  defineApiFunction({
    name: "mapping2D.selectFeature",
    title: "Select an object",
    description:
      "Selects an object the way a click on it does: highlighted, with the info box. Without layerId and where the click goes to the point itself; with them, to the matching object nearest to the point, also where other layers are drawn over it. Fails when nothing in view matches.",
    input: z.object({
      lat,
      lng,
      zoom: zoom
        .optional()
        .describe(
          "zoom to move to first; the map also moves when the point is out of view"
        ),
      layerId: layerId
        .optional()
        .describe(
          "catalog id of the object's layer; the layer has to be on the map"
        ),
      where: z
        .record(z.string(), z.union([z.string(), z.number()]))
        .optional()
        .describe(
          "property values the object must have, compared as trimmed strings"
        ),
    }),
    output: featureSelection.nullable(),
    ai: true,
    isAvailable: hasFeatureSelector2D,
    run: (request) => mapping2D.selectFeature(request),
  }),
] satisfies ApiFunction[];

export const mapping3DApi = [
  defineApiFunction({
    name: "mapping3D.isEnabled",
    title: "Is the 3D view on",
    description:
      "Whether the map shows its 3D view, with terrain and buildings, instead of the flat map.",
    input: noInput,
    output: z.boolean(),
    ...onMap,
    readOnly: true,
    run: () => mapping3D.isEnabled(),
  }),
  defineApiFunction({
    name: "mapping3D.setEnabled",
    title: "Switch the 3D view",
    description:
      "Switches the 3D view (terrain, buildings, tilted camera) on or off, like the 3D button on the map, and answers when the switch is over. The centre of the map stays. Not every page has a 3D view.",
    input: z.object({
      enabled: z.boolean().describe("true: 3D view, false: flat map"),
    }),
    output: z.object({
      enabled: z.boolean().describe("whether the 3D view is on now"),
      ready: z
        .boolean()
        .describe(
          "false when the view was still loading after 15 seconds; it goes on by itself"
        ),
    }),
    ai: true,
    isAvailable: () => hasMapAdapter() && mapping3D.isSupported(),
    run: ({ enabled }) => mapping3D.setEnabled(enabled),
  }),
] satisfies ApiFunction[];

export const configApi = [
  defineApiFunction({
    name: "config.getMappingConfig",
    title: "What the map shows",
    description:
      "The layers (bottom first, with visibility and opacity) and the base map, as the document a share link stores. Null while there is no app to ask.",
    input: noInput,
    output: mappingConfig.nullable(),
    ai: true,
    readOnly: true,
    isAvailable: hasConfigAdapter,
    run: () => config.getMappingConfig(),
  }),
] satisfies ApiFunction[];

/** Every API function the page offers without an addon. */
export const coreApiFunctions: readonly ApiFunction[] = [
  ...mapping2DApi,
  ...mapping3DApi,
  ...configApi,
];

/** Input and output of those functions, by name. */
export type CoreApiCalls = ApiCalls<
  | (typeof mapping2DApi)[number]
  | (typeof mapping3DApi)[number]
  | (typeof configApi)[number]
>;
