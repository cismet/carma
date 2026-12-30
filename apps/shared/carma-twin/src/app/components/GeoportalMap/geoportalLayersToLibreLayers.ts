import type { StyleSpecification } from "maplibre-gl";

import type { DynamicStylingOptionsConfig, Layer } from "@carma-mapping/layers";
import { FILTER_TYPES } from "@carma-mapping/layers";
import type { LibreLayer } from "@carma-mapping/core";
import {
  THREE_TILES_LAYER_TYPE,
  THREE_TILES_SHADER_KIND,
  TILES3D_BASEMAP,
} from "@carma-mapping/engines/maplibre";
import {
  applyDynamicStylingToStylesheet,
  buildFilterExpression,
  buildFilterGlobalState,
} from "@carma-mapping/components";

import { cacheableWms } from "../../helper/cacheable-wms";
import { is3dAnnotationAdhocLayer } from "../../helper/adhoc-feature-utils";
import { layerOpacityInView } from "../../helper/raster-3d-opacity";

type ThreeTilesLibreLayer = Extract<LibreLayer, { type: "three-tiles" }>;

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * A tileset that shows on its own: no basemap drape, no MapLibre terrain. The
 * fetched style's carmaConf is merged into the layer's conf, so `3d.basemap`
 * is readable there; a `carmaconf://standaloneMesh` keyword in the style's
 * layerInfo works the same way and persists with the layer.
 */
export const layerIsStandaloneMesh = (layer: Layer): boolean => {
  if (!layer.visible) return false;
  const style = (layer.props as { style?: unknown } | undefined)?.style;
  const styleConfig = (
    style as
      | { metadata?: { carmaConf?: { "3d"?: { basemap?: unknown } } } }
      | undefined
  )?.metadata?.carmaConf?.["3d"];
  if (styleConfig?.basemap === TILES3D_BASEMAP.NONE) return true;
  const conf = layer.conf as Record<string, unknown> | undefined;
  if (
    (conf?.["3d"] as { basemap?: unknown } | undefined)?.basemap ===
    TILES3D_BASEMAP.NONE
  )
    return true;
  const flag = conf?.standaloneMesh;
  return flag === true || flag === "" || flag === "true";
};

/**
 * What a drawn layer that shows `semanticIdentifier` covers: the whole city,
 * or the area of the GeoJSON its style names as `semanticFootprint`. Null for
 * a layer that is off or shows something else.
 */
export const layerSemanticCover = (
  layer: Layer,
  semanticIdentifier: string
): "all" | { footprint: string } | null => {
  if (!layer.visible) return null;
  const style = (layer.props as { style?: unknown } | undefined)?.style;
  const styleConf = (
    style as { metadata?: { carmaConf?: Record<string, unknown> } } | undefined
  )?.metadata?.carmaConf;
  const conf = {
    ...(layer.conf as Record<string, unknown> | undefined),
    ...styleConf,
  };
  if (conf.semanticIdentifier !== semanticIdentifier) return null;
  return typeof conf.semanticFootprint === "string" && conf.semanticFootprint
    ? { footprint: conf.semanticFootprint }
    : "all";
};

/**
 * App-owned rows (vehicle animation, measurements, shadow) sit in the layer
 * stack with a `__` id; they are not user content that needs a basemap.
 */
export const isAppOwnedLayer = (layer: Layer): boolean =>
  layer.id.startsWith("__");

export const parseThreeTilesLayer = (
  layer: Layer
): ThreeTilesLibreLayer | null => {
  const candidate = (layer.conf as Record<string, unknown> | undefined)
    ?.threeTiles;
  if (!candidate || typeof candidate !== "object") return null;

  const config = candidate as Record<string, unknown>;
  const shader = config.shader;
  if (typeof config.url !== "string" || !shader || typeof shader !== "object") {
    return null;
  }

  const shaderConfig = shader as Record<string, unknown>;
  if (
    shaderConfig.kind !== THREE_TILES_SHADER_KIND.CLAY ||
    typeof shaderConfig.color !== "string"
  ) {
    return null;
  }

  const origin = config.origin;
  const validOrigin =
    Array.isArray(origin) && origin.length === 2 && origin.every(isFiniteNumber)
      ? ([origin[0], origin[1]] as [number, number])
      : undefined;

  return {
    type: THREE_TILES_LAYER_TYPE,
    name: layer.title || layer.id,
    carmaLayerId: layer.id,
    url: config.url,
    shader: {
      kind: THREE_TILES_SHADER_KIND.CLAY,
      color: shaderConfig.color,
      ...(isFiniteNumber(shaderConfig.roughness)
        ? { roughness: shaderConfig.roughness }
        : {}),
      ...(isFiniteNumber(shaderConfig.metalness)
        ? { metalness: shaderConfig.metalness }
        : {}),
    },
    ...(validOrigin ? { origin: validOrigin } : {}),
    ...(isFiniteNumber(config.errorTarget)
      ? { errorTarget: config.errorTarget }
      : {}),
    ...(isFiniteNumber(config.requestConcurrency)
      ? { requestConcurrency: config.requestConcurrency }
      : {}),
    opacity: layer.opacity ?? 1,
  };
};

const collectDynamicStylingConfigs = (
  layer: Layer
): DynamicStylingOptionsConfig[] => {
  if (Array.isArray(layer.dynamicStyling)) {
    return layer.dynamicStyling;
  }
  return layer.dynamicStyling ? [layer.dynamicStyling] : [];
};

const buildDynamicStylingTransform = (
  layer: Layer
): { transform: (style: any) => any; key: string } | null => {
  const configs = collectDynamicStylingConfigs(layer);
  if (!configs.length) {
    return null;
  }
  const selections =
    typeof layer.dynamicStylingSelection === "object" &&
    layer.dynamicStylingSelection !== null
      ? (layer.dynamicStylingSelection as Record<number, string>)
      : {};
  const effective = configs.map((config, idx) => ({
    config,
    selection: selections[idx] ?? config.default,
  }));
  if (
    effective.every(({ config, selection }) => selection === config.default)
  ) {
    return null;
  }
  const transform = (style: any) => {
    let current = style;
    for (const { config, selection } of effective) {
      if (selection === config.default) {
        continue;
      }
      const next = applyDynamicStylingToStylesheet(
        current,
        layer.id,
        config,
        selection
      );
      if (next) {
        current = next;
      }
    }
    return current;
  };
  const key = effective.map(({ selection }) => selection).join("|");
  return { transform, key };
};

/**
 * Holds a row's place in the layer order for an addon that draws with layers of
 * its own, see `style-slot.ts` in the addons.
 */
const styleSlotPlaceholder = (slot: string): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [
    {
      id: "slot",
      type: "background",
      layout: { visibility: "none" },
      metadata: { carmaConf: { slot } },
    },
  ],
});

export type GeoportalLibreLayerOptions = {
  /** The 3D measurement addon draws saved 3D measurement sets; their flat style stays off the map. */
  skip3dMeasurementSets?: boolean;
  /** The 3D view is on and shows the base map, which an untouched raster lets show through. */
  on3dMap?: boolean;
};

export const geoportalLayersToLibreLayers = (
  layers: Layer[],
  {
    skip3dMeasurementSets = false,
    on3dMap = false,
  }: GeoportalLibreLayerOptions = {}
): LibreLayer[] => {
  const result: LibreLayer[] = [];

  for (const layer of layers) {
    if (!layer.visible) {
      continue;
    }
    const threeTilesLayer = parseThreeTilesLayer(layer);
    if (threeTilesLayer) {
      result.push(threeTilesLayer);
      continue;
    }
    const styleSlot = layer.conf?.styleSlot;
    if (typeof styleSlot === "string") {
      result.push({
        type: "vector",
        name: layer.id,
        carmaLayerId: layer.id,
        style: styleSlotPlaceholder(styleSlot),
      });
      continue;
    }
    if (!layer.props) {
      continue;
    }

    if (layer.layerType === "wmts" || layer.layerType === "wmts-nt") {
      const { url, name } = layer.props as { url?: string; name?: string };
      if (!url || !name) {
        continue;
      }
      result.push({
        type: "wmts",
        ...cacheableWms({ url, layers: name, transparent: true }),
        carmaLayerId: layer.id,
        opacity: layerOpacityInView(layer, on3dMap),
        ...(layer.opacityTransition !== undefined
          ? { opacityTransition: layer.opacityTransition }
          : {}),
        ...(layer.layerType === "wmts-nt" ? { nonTiled: true } : {}),
      });
    } else if (layer.layerType === "vector") {
      if (skip3dMeasurementSets && is3dAnnotationAdhocLayer(layer)) {
        continue;
      }
      const { style } = layer.props as {
        style?: string | StyleSpecification;
      };
      if (!style) {
        continue;
      }
      const buttonsFilterConfig =
        layer.filterConfig && layer.filterConfig.filterType !== FILTER_TYPES.POI
          ? layer.filterConfig
          : null;
      const userFilter =
        buttonsFilterConfig && layer.filterState
          ? buildFilterExpression(buttonsFilterConfig, layer.filterState)
          : null;
      const dynamicTransform = buildDynamicStylingTransform(layer);
      result.push({
        type: "vector",
        name: layer.id,
        carmaLayerId: layer.id,
        style,
        opacity: layer.opacity ?? 1,
        ...(layer.opacityTransition !== undefined
          ? { opacityTransition: layer.opacityTransition }
          : {}),
        ...(userFilter
          ? {
              userFilter,
              userGlobalState: buildFilterGlobalState(
                buttonsFilterConfig!,
                layer.filterState!
              ),
              userFilterLayerPattern: buttonsFilterConfig!.layerPattern,
            }
          : {}),
        ...(dynamicTransform
          ? {
              userStyleTransform: dynamicTransform.transform,
              userStyleTransformKey: dynamicTransform.key,
            }
          : {}),
      });
    }
  }

  return result;
};
