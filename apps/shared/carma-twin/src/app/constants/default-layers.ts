import type { AdditionalStyleLayer } from "@carma-mapping/layers";
import { isAvailable, type Availability } from "@carma-commons/utils";

import { availabilityContext } from "../config/availability";
import { twin } from "../twin";

/**
 * Layers that are on the map without anyone adding them.
 *
 * A default layer is written as a style url, the same shorthand the catalog's
 * `additionalLayers` and a style dropped onto the map use: title, texts, legend
 * and the addons the layer launches all come from the style's
 * `metadata.carmaConf`, so nothing about it is repeated here. What makes it a
 * default is only that it lives in the instance's `defaultLayers`.
 *
 * The counterpart for a tool rather than a layer is `DEFAULT_WORKFLOWS`: that
 * list hands an engine its definition through a route's addons, this one puts a
 * layer in the stack. A style whose `carmaConf.tools` carry a complete engine
 * config needs no entry there, since the layer launches the engine itself once
 * it is in the stack, see `getLayerLaunchedAddons`.
 *
 * These are the plain geoportal's layers. A Fachzwilling states its content
 * through its own route (`additionalLayers`, `addons`, `perspectives`), so
 * `useDefaultLayers` seeds nothing on those routes, nor on `/publish`.
 */
export type DefaultLayer = AdditionalStyleLayer & {
  /** where the layer is on the map; omitted means every deployment */
  availability?: Availability;
  /**
   * What the layer row calls it, instead of the style's own
   * `layerInfo.title`. A style's title has to tell it apart from its sibling
   * variants, which is why it names the timetable and the tilting; as the
   * app's own row there is nothing to tell it apart from, so it can say what
   * it is. Everything else about the row still comes from the style.
   */
  title?: string;
};

export const DEFAULT_LAYERS: DefaultLayer[] = twin.defaultLayers ?? [];

/** The default layers of this deployment. */
export const defaultLayers = (
  layers: DefaultLayer[] = DEFAULT_LAYERS
): DefaultLayer[] =>
  layers.filter((layer) =>
    isAvailable(layer.availability, availabilityContext)
  );

/** the stack id of a default layer, the one a drop of that url would give it */
export const defaultLayerId = (layer: DefaultLayer): string =>
  layer.id ?? `custom:${layer.styleUrl}`;
