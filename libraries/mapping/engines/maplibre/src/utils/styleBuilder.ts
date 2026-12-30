/**
 * Style builder utilities for MapLibre GL
 *
 * Handles conversion of vector styles and GeoJSON layers to MapLibre style specification.
 */

import type {
  StyleSpecification,
  ExpressionSpecification,
  LayerSpecification,
  SpriteSpecification,
  GeoJSONSourceSpecification,
  SourceSpecification,
  StateSpecification,
} from "maplibre-gl";
import {
  setForcedCachePrefixes,
  sourceUrlPrefixes,
  styleForcesCache,
} from "./forcedCache";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import WMSCapabilities from "wms-capabilities";
import { extractCarmaConfig, md5FetchJSON } from "@carma-commons/utils";
import { getCityDefaultStyle } from "../constants/wuppertalDefaultStyle";
import { LibreLayer, type OpacityTransition } from "../components/LibreMap";
import { buildDimExpression, presentsFilterAsDim } from "./dimExpression";
import type { FilterPresentation } from "@carma-mapping/contexts";
import {
  createNonTiledImageSource,
  createNonTiledMetadata,
} from "./nonTiledWms";
import {
  styleProvidesTerrain,
  withTerrainProviderMetadata,
} from "./terrainProviderMetadata";
import { resolveStyleCutouts } from "./resolveStyleCutouts";
import {
  prefixImageExpression,
  prefixSpriteImages,
  resolveSpriteNamespace,
  SPRITE_IMAGE_LAYOUT_PROPERTIES,
  SPRITE_IMAGE_PAINT_PROPERTIES,
  type SpriteNamespace,
  type SpriteRegistration,
} from "./spriteNamespace";
import { fetchStyleJson, fetchStyleResource } from "./fetch-style-resource";
import { scaleOpacity } from "./scaleOpacity";

// Inlined from @carma-mapping/layers to avoid circular dependency through portals
interface WMSLayerLike {
  Name?: string;
  Layer?: WMSLayerLike[];
  KeywordList?: string[];
  [key: string]: unknown;
}

const getLeafLayers = (
  layer: WMSLayerLike,
  leafLayers: WMSLayerLike[] = []
): WMSLayerLike[] => {
  if (layer.Layer && Array.isArray(layer.Layer) && layer.Layer.length > 0) {
    layer.Layer.forEach((subLayer) =>
      getLeafLayers(subLayer as WMSLayerLike, leafLayers)
    );
  } else {
    leafLayers.push(layer);
  }
  return leafLayers;
};

const getAllLeafLayers = (capabilities: unknown): WMSLayerLike[] => {
  const caps = capabilities as { Capability?: { Layer?: WMSLayerLike } };
  const rootLayer = caps?.Capability?.Layer;
  if (!rootLayer) return [];
  return getLeafLayers(rootLayer);
};

export interface VectorStyle {
  name: string;
  /** URL string (fetched) or inline maplibre style spec (used directly). */
  style: string | StyleSpecification;
  layer?: string;
  infoboxMapping?: string[];
  /** Optional filter expression to AND into every style layer in this vector style
   *  during construction. Original filter is preserved at metadata.originalFilter. */
  userFilter?: unknown[] | null;
  /** Values for global state the style declares in its root `state`. See
   *  LibreMap.VectorStyle.userGlobalState. */
  userGlobalState?: Record<string, unknown>;
  /** Restricts `userFilter` to style layers whose id contains this string. */
  userFilterLayerPattern?: string;
  /** Optional pure transform applied to the freshly fetched/cloned stylesheet
   *  before it is merged. See LibreMap.VectorStyle.userStyleTransform. */
  userStyleTransform?: (style: any) => any;
  /** Serializable fingerprint of `userStyleTransform`. See LibreMap. */
  userStyleTransformKey?: string;
}

export interface GeoJsonStyleMetadata {
  sourceId: string;
  uniqueColors: string[];
}

// TODO: fix interface
// @ts-expect-error WMSCapabilities has no types
const parser = new WMSCapabilities();

/**
 * Get the correct paint property name for a layer type
 */
export const getPaintProperty = (
  layerStyle: LayerSpecification
): string | null => {
  const type = layerStyle.type;
  switch (type) {
    case "symbol":
      return layerStyle.id.includes("labels") ? "text-opacity" : "icon-opacity";
    case "raster":
      return "raster-opacity";
    case "line":
      return "line-opacity";
    case "fill":
      return "fill-opacity";
    case "circle":
      return "circle-opacity";
    case "background":
      return "background-opacity";
    case "fill-extrusion":
      return "fill-extrusion-opacity";
    case "heatmap":
      return "heatmap-opacity";
    default:
      // hillshade and other types have no simple opacity property
      return null;
  }
};

/**
 * Normalise a layer's requested opacity animation into MapLibre's transition
 * shape, or null when it wants none and MapLibre's default should stand.
 */
export const toOpacityTransitionSpec = (
  transition: OpacityTransition | undefined
): { duration: number; delay?: number } | null => {
  if (transition === undefined) return null;
  return typeof transition === "number" ? { duration: transition } : transition;
};

/** Legacy MapLibre/Mapbox "stops function" object, e.g. { stops: [[9, 0.32], [24, 1]] }. */
type StopsObject = { stops: [number, unknown][]; [k: string]: unknown };

export const isStopsObject = (value: unknown): value is StopsObject =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Array.isArray((value as { stops?: unknown }).stops);

export const scaleStopsObject = (
  stopsObj: StopsObject,
  scaleValue: (value: unknown) => unknown
): StopsObject => ({
  ...stopsObj,
  stops: stopsObj.stops.map(
    ([zoom, value]) => [zoom, scaleValue(value)] as [number, unknown]
  ),
});

/**
 * Apply marker symbol size scaling to a style
 */
export const styleManipulation = (
  markerSymbolSize: number,
  style: StyleSpecification
): StyleSpecification => {
  const scale = markerSymbolSize / 35;
  const newStyle = JSON.parse(JSON.stringify(style)) as StyleSpecification;

  if (newStyle.layers) {
    newStyle.layers = newStyle.layers.map((layer) => {
      if (layer.type !== "symbol") return layer;

      const updatedLayer = { ...layer };
      const layout = updatedLayer.layout || {};

      const hasIconSize = layout["icon-size"] !== undefined;
      const hasTextSize = layout["text-size"] !== undefined;

      if (hasIconSize) {
        const iconSize = layout["icon-size"];
        if (typeof iconSize === "number") {
          updatedLayer.layout = {
            ...layout,
            "icon-size": iconSize * scale,
          };
        } else if (Array.isArray(iconSize) && iconSize[0] === "interpolate") {
          // Handle interpolate expressions with stops
          const newIconSize = [...iconSize] as unknown[];
          // Find stops array (usually at index 3 and onwards, in pairs)
          for (let i = 3; i < newIconSize.length; i += 2) {
            if (typeof newIconSize[i + 1] === "number") {
              (newIconSize[i + 1] as number) =
                (newIconSize[i + 1] as number) * scale;
            }
          }
          updatedLayer.layout = {
            ...layout,
            "icon-size": newIconSize as typeof iconSize,
          };
        } else if (isStopsObject(iconSize)) {
          updatedLayer.layout = {
            ...layout,
            "icon-size": scaleStopsObject(
              iconSize,
              (value) => (value as number) * scale
            ) as typeof iconSize,
          };
        }
      }

      if (hasTextSize) {
        const textSize = layout["text-size"];
        if (typeof textSize === "number") {
          updatedLayer.layout = {
            ...(updatedLayer.layout || layout),
            "text-size": textSize * scale,
          };
        }

        const textOffset = layout["text-offset"];
        if (Array.isArray(textOffset) && textOffset[0] === "interpolate") {
          // Handle interpolate expressions with stops
          const newTextOffset = [...textOffset] as unknown[];
          // Find stops array (usually at index 3 and onwards, in pairs)
          for (let i = 3; i < newTextOffset.length; i += 2) {
            if (
              Array.isArray(newTextOffset[i + 1]) &&
              (newTextOffset[i + 1] as unknown[])[0] === "literal"
            ) {
              // Scale the y-offset (second element of the literal array)
              const literalArray = [
                ...((newTextOffset[i + 1] as unknown[])[1] as number[]),
              ] as number[];
              literalArray[1] = literalArray[1] * scale;
              newTextOffset[i + 1] = ["literal", literalArray];
            }
          }
          updatedLayer.layout = {
            ...(updatedLayer.layout || layout),
            "text-offset": newTextOffset as typeof textOffset,
          };
        } else if (Array.isArray(textOffset) && textOffset.length === 2) {
          const x = typeof textOffset[0] === "number" ? textOffset[0] : 0;
          const y = typeof textOffset[1] === "number" ? textOffset[1] : 0;
          updatedLayer.layout = {
            ...(updatedLayer.layout || layout),
            "text-offset": [x, y * scale] as typeof textOffset,
          };
        } else if (isStopsObject(textOffset)) {
          updatedLayer.layout = {
            ...(updatedLayer.layout || layout),
            "text-offset": scaleStopsObject(textOffset, (value) => {
              const offset = value;
              return [offset[0], offset[1] * scale];
            }) as typeof textOffset,
          };
        }
      }

      return updatedLayer;
    });
  }

  return newStyle;
};

export const applySymbolScalingToMap = (
  map: import("maplibre-gl").Map,
  markerSymbolSize: number,
  baseStyleLayers: LayerSpecification[]
): void => {
  // Reuse styleManipulation so live updates scale exactly like the initial build
  const { layers: scaledLayers = [] } = styleManipulation(markerSymbolSize, {
    version: 8,
    sources: {},
    layers: baseStyleLayers,
  });

  for (const scaledLayer of scaledLayers) {
    if (scaledLayer.type !== "symbol") continue;
    const layerId = scaledLayer.id;

    // Check layer still exists on the map
    if (!map.getLayer(layerId)) continue;

    const layout = scaledLayer.layout || {};
    for (const property of ["icon-size", "text-size", "text-offset"] as const) {
      if (layout[property] !== undefined) {
        map.setLayoutProperty(layerId, property, layout[property]);
      }
    }
  }
};

/**
 * Get vector layer mapping from WMS capabilities or style metadata
 */
export const getVectorMapping = async (
  vectorStyles: VectorStyle[]
): Promise<Record<string, string[] | string>> => {
  const mapping: Record<string, string[] | string> = {};

  const layerPromises = vectorStyles.map(async (vectorStyle) => {
    let capabilitiesLayer = "";
    let capabilitiesUrl = "";
    let infoboxMapping: string[] | string | boolean =
      vectorStyle.infoboxMapping || [];
    let fetchedStyleJson: Record<string, unknown> | undefined;

    // First, try to get mapping from the vector style's metadata. When the
    // style is an inline spec, read it directly; when it is a URL string,
    // fetch and parse it.
    if (!vectorStyle.infoboxMapping && vectorStyle.style) {
      try {
        const styleJson: any =
          typeof vectorStyle.style === "string"
            ? await fetchStyleJson<any>(vectorStyle.style)
            : vectorStyle.style;
        fetchedStyleJson = styleJson;

        const styleKeywords =
          styleJson.metadata?.carmaConf?.layerInfo?.keywords;
        if (styleKeywords && Array.isArray(styleKeywords)) {
          const extractedFromStyle = extractCarmaConfig(styleKeywords);
          if (
            extractedFromStyle?.infoboxMapping &&
            (Array.isArray(extractedFromStyle.infoboxMapping) ||
              typeof extractedFromStyle.infoboxMapping === "string") &&
            extractedFromStyle.infoboxMapping.length > 0
          ) {
            infoboxMapping = extractedFromStyle.infoboxMapping;
          }
        }

        if (
          (!infoboxMapping ||
            (Array.isArray(infoboxMapping) && infoboxMapping.length === 0)) &&
          styleJson.layers
        ) {
          for (const layer of styleJson.layers) {
            const layerKeywords = layer.metadata?.carmaConf?.keywords;
            if (layerKeywords && Array.isArray(layerKeywords)) {
              const extractedFromLayer = extractCarmaConfig(layerKeywords);
              if (
                extractedFromLayer?.infoboxMapping &&
                (Array.isArray(extractedFromLayer.infoboxMapping) ||
                  typeof extractedFromLayer.infoboxMapping === "string") &&
                extractedFromLayer.infoboxMapping.length > 0
              ) {
                infoboxMapping = extractedFromLayer.infoboxMapping;
                break; // Use first layer with mapping found
              }
            }
          }
        }
      } catch (error) {
        console.warn("Error fetching vector style for carmaConf:", error);
      }
    }

    // Fallback to WMS capabilities if no mapping found yet
    if (
      vectorStyle.layer &&
      (!infoboxMapping ||
        (Array.isArray(infoboxMapping) && infoboxMapping.length === 0))
    ) {
      const atIdx = vectorStyle.layer.indexOf("@");
      if (atIdx > 0) {
        capabilitiesLayer = vectorStyle.layer.substring(0, atIdx);
        capabilitiesUrl = vectorStyle.layer.substring(atIdx + 1);
        if (capabilitiesUrl && !vectorStyle.infoboxMapping) {
          // An unreachable capabilities service must not reject this promise:
          // it would abort the mapping for every other layer as well.
          try {
            const capabilitiesText = await fetchStyleResource(
              capabilitiesUrl,
              (response) => response.text()
            );
            const fetchedCapabilities = parser.toJSON(capabilitiesText);
            if (!fetchedCapabilities) {
              return;
            }

            const allLayers = getAllLeafLayers(fetchedCapabilities);
            const targetLayer = allLayers.find(
              (l) => l.Name === capabilitiesLayer
            );

            if (targetLayer) {
              const extractedCarmaConf = extractCarmaConfig(
                targetLayer.KeywordList
              );
              const rawMapping = extractedCarmaConf?.infoboxMapping;
              infoboxMapping =
                Array.isArray(rawMapping) || typeof rawMapping === "string"
                  ? rawMapping
                  : [];
            }
          } catch (error) {
            console.warn(
              "[styleBuilder] WMS capabilities unreachable — no infobox mapping",
              { url: capabilitiesUrl, error }
            );
            return;
          }
        }
      }
    }

    const layerId = capabilitiesLayer || vectorStyle.name;

    if (
      (Array.isArray(infoboxMapping) && infoboxMapping.length > 0) ||
      typeof infoboxMapping === "string"
    ) {
      mapping[layerId] = infoboxMapping;

      // Also index by source IDs and source-layer names from the style JSON
      // so 3D click handlers (which only know source/sourceLayer) can find the mapping.
      if (fetchedStyleJson) {
        const sources = fetchedStyleJson.sources as
          | Record<string, unknown>
          | undefined;
        if (sources) {
          for (const srcId of Object.keys(sources)) {
            if (!mapping[srcId]) {
              mapping[srcId] = infoboxMapping;
            }
          }
        }
        const styleLayers = fetchedStyleJson.layers as
          | Array<Record<string, unknown>>
          | undefined;
        if (styleLayers) {
          for (const sl of styleLayers) {
            const srcLayer = sl["source-layer"] as string | undefined;
            if (srcLayer && !mapping[srcLayer]) {
              mapping[srcLayer] = infoboxMapping;
            }
          }
        }
      }
    }
  });

  await Promise.all(layerPromises);

  return mapping;
};

/**
 * Extract GeoJSON data from a URL with caching
 */
export const extractGeoJson = async (
  geoJson: string
): Promise<GeoJSON.FeatureCollection> => {
  const result = await md5FetchJSON("libreGeoJson", geoJson);
  return result as unknown as GeoJSON.FeatureCollection;
};

/**
 * Convert Web Mercator coordinates to WGS84
 */
function convertTo4326(x: number, y: number): [number, number] {
  const lng = (x * 180) / 20037508.34;
  const lat =
    (Math.atan(Math.exp((y * Math.PI) / 20037508.34)) * 360) / Math.PI - 90;
  return [lng, lat];
}

/**
 * Source id of a geojson LibreLayer. Name-based so it stays stable when the
 * layer is reordered.
 */
export const getGeoJsonSourceId = (layerName: string): string =>
  `geojson-source-${layerName.replace(/[^a-zA-Z0-9]/g, "-")}`;

/**
 * Transform POI features from Web Mercator to WGS84.
 * Features without Point coordinates (e.g. `geometry: null`) are dropped:
 * a single broken feature must not take the whole layer down.
 */
export const transformedPois = (
  pois: GeoJSON.FeatureCollection
): GeoJSON.FeatureCollection => {
  const features = pois.features.filter((feature) => {
    const coordinates = (feature.geometry as GeoJSON.Point | null)?.coordinates;
    return Array.isArray(coordinates) && coordinates.length >= 2;
  });
  if (features.length < pois.features.length) {
    console.warn("[styleBuilder] skipping POI features without coordinates", {
      skipped: pois.features.length - features.length,
    });
  }
  return {
    ...pois,
    features: features.map((feature) => ({
      ...feature,
      geometry: {
        ...feature.geometry,
        coordinates: convertTo4326(
          ...((feature.geometry as GeoJSON.Point).coordinates as [
            number,
            number
          ])
        ),
      },
    })),
  } as GeoJSON.FeatureCollection;
};

export interface VectorStylesToMapLibreStyleOptions {
  layers?: LibreLayer[];
  backgroundStyle?: StyleSpecification;
  clusteringEnabled?: boolean;
  /** Override glyphs (font) URL. undefined = use from first vector layer style, string = use this URL */
  overrideGlyphs?: string;
  /** What a layer's `userFilter` does: hide the rest (default) or fade it.
   *  Map-wide policy, set by whoever wants the highlight reading; the layers
   *  themselves stay unaware of it. */
  filterPresentation?: FilterPresentation;
  /** Move the selection style layers of the added layers above all added
   *  layers, so a selection is not covered by the layers stacked above it.
   *  A selected point lifts together with its icon and label; hatched
   *  (pattern) selections keep their place. */
  selectionOnTop?: boolean;
}

/** Which MapLibre sources a host app layer (`carmaLayerId`) ended up owning. */
export interface LayerSourceRegistration {
  carmaLayerId: string;
  sourceIds: string[];
  /**
   * url of a light variant of the layer's style for the boot map, from the
   * style's `metadata.carmaConf.bootStyle` (relative to the style's url)
   */
  bootStyle?: string;
}

/** `metadata.carmaConf.bootStyle` of a style, resolved against its url */
const readBootStyle = (
  style: StyleSpecification,
  styleUrl: string | undefined
): string | undefined => {
  const carmaConf = (style.metadata as { carmaConf?: unknown } | undefined)
    ?.carmaConf as { bootStyle?: unknown } | undefined;
  const bootStyle = carmaConf?.bootStyle;
  if (typeof bootStyle !== "string" || bootStyle === "") return undefined;
  try {
    return new URL(bootStyle, styleUrl).href;
  } catch {
    return undefined;
  }
};

export interface VectorStylesToMapLibreStyleResult {
  style: StyleSpecification;
  geoJsonMetadata: GeoJsonStyleMetadata[];
  layerSources: LayerSourceRegistration[];
  failedLayerIds: string[];
}

/**
 * A layer with several invalid properties can report them one at a time, so the
 * style is re-validated after a drop. Bounded because a validator that keeps
 * reporting an error we cannot attribute to a layer must not spin forever.
 */
const MAX_VALIDATION_PASSES = 3;

/** `layers[2].paint.line-opacity: …` -> 2 */
const layerIndexFromMessage = (message: string): number | null => {
  const match = /^layers\[(\d+)\]/.exec(message);
  return match ? Number(match[1]) : null;
};

const dropInvalidLayers = (
  style: StyleSpecification,
  layerSources: LayerSourceRegistration[]
): string[] => {
  const ownerBySource = new Map<string, string>();
  for (const { carmaLayerId, sourceIds } of layerSources) {
    for (const sourceId of sourceIds) {
      ownerBySource.set(sourceId, carmaLayerId);
    }
  }

  const failed = new Set<string>();

  for (let pass = 0; pass < MAX_VALIDATION_PASSES; pass++) {
    const errors = validateStyleMin(style);
    if (errors.length === 0) {
      break;
    }

    const messagesByIndex = new Map<number, string[]>();
    for (const error of errors) {
      const index = layerIndexFromMessage(error.message);
      if (index === null) {
        // Not a layer problem (a source, the sprite, the glyphs): there is
        // nothing to drop, and MapLibre will refuse the style. Say so loudly.
        console.error(
          "[styleBuilder] invalid style outside of a layer, MapLibre will reject it:",
          error.message
        );
        continue;
      }
      const messages = messagesByIndex.get(index) ?? [];
      messages.push(error.message);
      messagesByIndex.set(index, messages);
    }
    if (messagesByIndex.size === 0) {
      break;
    }

    style.layers = style.layers.filter((styleLayer, index) => {
      const messages = messagesByIndex.get(index);
      if (!messages) {
        return true;
      }
      const source = (styleLayer as { source?: string }).source;
      const carmaLayerId = source ? ownerBySource.get(source) : undefined;
      if (carmaLayerId) {
        failed.add(carmaLayerId);
      }
      console.warn(
        "[styleBuilder] dropping layer MapLibre would reject — the rest of the style is kept",
        { layer: styleLayer.id, carmaLayerId, errors: messages }
      );
      return false;
    });
  }

  return [...failed];
};

/**
 * Convert vector styles and GeoJSON layers to a MapLibre style specification
 */
export const vectorStylesToMapLibreStyle = async ({
  layers,
  backgroundStyle,
  clusteringEnabled = true,
  overrideGlyphs,
  filterPresentation = null,
  selectionOnTop = false,
}: VectorStylesToMapLibreStyleOptions): Promise<VectorStylesToMapLibreStyleResult> => {
  const defaultSprite = "https://tiles.cismet.de/poi/sprites";
  const customSprites: SpriteSpecification = [];
  // Register sprites once per URL: MapLibre rejects a sprite array that lists
  // the same URL twice, and the slugified URL makes the id the same too
  const registerSprites = (namespace: SpriteNamespace) => {
    const registeredSprites = customSprites as SpriteRegistration[];
    for (const sprite of namespace.sprites) {
      if (!registeredSprites.some((s) => s.id === sprite.id)) {
        registeredSprites.push(sprite);
      }
    }
  };
  const geoJsonMetadata: GeoJsonStyleMetadata[] = [];
  const layerSources: LayerSourceRegistration[] = [];
  // ids of added layers placed beneath a base layer (see beneathBaseLayerId)
  const beneathLayerIds = new Set<string>();
  const failedLayerIds: string[] = [];
  // url prefixes of the sources of styles marked `carmaConf.cache: "forced"`
  const forcedCachePrefixes: string[] = [];

  // Build stable, position-independent source/layer ids. Deriving ids from the
  // layer's content (WMS layers / name) instead of its array index means a
  // reorder produces ids identical to the previous render, so MapLibre's
  // setStyle diff keeps the existing sources (and their cached tiles) and only
  // reorders layers — no GetMap refetch. A numeric suffix is appended only when
  // two layers would otherwise collide on the same base id (rare: duplicate WMS
  // layers / names).
  const usedIds = new Set<string>();
  const makeUniqueId = (base: string): string => {
    let candidate = base;
    let suffix = 2;
    while (usedIds.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(candidate);
    return candidate;
  };

  // Use provided backgroundStyle or the city's default
  const baseStyle: StyleSpecification =
    backgroundStyle || getCityDefaultStyle();

  const style: StyleSpecification = {
    ...baseStyle,
    // Deep-copy layers and sources so mutations (push, spread-assign) never affect baseStyle
    layers: [...(baseStyle.layers || [])],
    sources: { ...(baseStyle.sources || {}) },
    // glyphs: set explicitly if provided, otherwise filled from first vector layer below
    ...(overrideGlyphs ? { glyphs: overrideGlyphs } : {}),
    sprite: defaultSprite,
  };

  // Process layers array if provided
  if (layers && layers.length > 0) {
    // Fetch all remote data in parallel, then merge sequentially.
    // A layer whose remote data is unreachable resolves to null and is skipped:
    // rejecting here would abort the whole style build, leaving the map blank
    // and every layer stuck in "preparing" because setStyle never runs.
    const prefetched = await Promise.all(
      layers.map(async (layer) => {
        try {
          if (layer.type === "vector") {
            if (!layer.style) {
              console.warn(
                "[styleBuilder] vector layer has no style — skipping",
                { name: layer.name }
              );
              return null;
            }
            if (typeof layer.style === "string") {
              const fetched = await fetchStyleJson<any>(layer.style);
              const transformed = layer.userStyleTransform
                ? layer.userStyleTransform(fetched) ?? fetched
                : fetched;
              return {
                type: "vector" as const,
                data: resolveStyleCutouts(transformed, layer.style),
              };
            }
            // Deep-clone the inline spec so the per-render prefixing below
            // doesn't mutate the caller's object (which would compound IDs
            // on every rerender).
            const cloned = JSON.parse(JSON.stringify(layer.style));
            const transformed = layer.userStyleTransform
              ? layer.userStyleTransform(cloned) ?? cloned
              : cloned;
            return {
              type: "vector" as const,
              data: resolveStyleCutouts(transformed, undefined),
            };
          } else if (layer.type === "geojson") {
            const result = await extractGeoJson(layer.data!);
            return { type: "geojson" as const, data: transformedPois(result) };
          } else if (layer.type === "wms" || layer.type === "wmts") {
            return { type: "wms" as const, data: layer };
          } else if (layer.type === "tiles") {
            return { type: "tiles" as const, data: layer };
          }
          return null;
        } catch (error) {
          console.warn(
            "[styleBuilder] layer data unreachable — skipping layer",
            {
              name: (layer as { name?: string }).name,
              type: layer.type,
              error,
            }
          );
          if (layer.carmaLayerId) {
            failedLayerIds.push(layer.carmaLayerId);
          }
          return null;
        }
      })
    );

    for (let index = 0; index < layers.length; index++) {
      const layer = layers[index];
      const fetched = prefetched[index];
      if (!fetched) continue;

      const recordSources = (sourceIds: string[], bootStyle?: string) => {
        if (layer.carmaLayerId && sourceIds.length > 0) {
          layerSources.push({
            carmaLayerId: layer.carmaLayerId,
            sourceIds,
            ...(bootStyle ? { bootStyle } : {}),
          });
        }
      };

      if (layer.type === "vector") {
        const additionalStyle = fetched.data;
        const providesTerrain = styleProvidesTerrain(additionalStyle);
        let capabilitiesLayer = "";

        if (layer.layer) {
          const atIdx = layer.layer.indexOf("@");
          capabilitiesLayer = layer.layer.substring(0, atIdx);
        }

        const layerId = capabilitiesLayer || layer.name;

        // Namespace source IDs to avoid collisions between vector layers that
        // happen to use the same internal source name (e.g. multiple saved
        // measurements both naming their source "adhoc"). Build a rename map,
        // emit a namespaced sources object, and rewrite each layer's `source`
        // reference below.
        const sourceRename: Record<string, string> = {};
        const namespacedSources: Record<string, SourceSpecification> = {};
        for (const [srcId, srcDef] of Object.entries(
          (additionalStyle.sources as Record<string, SourceSpecification>) || {}
        )) {
          const namespacedId = `${layerId}::${srcId}`;
          sourceRename[srcId] = namespacedId;
          namespacedSources[namespacedId] = srcDef;
          if (styleForcesCache(additionalStyle)) {
            forcedCachePrefixes.push(...sourceUrlPrefixes(srcDef));
          }
        }

        // A sprite array (MapLibre >= 3) contributes one registration per entry
        const spriteNamespace = resolveSpriteNamespace(
          additionalStyle.sprite,
          layerId.replace(":", "_")
        );
        registerSprites(spriteNamespace);
        // The host's expression says which features are meant. Whether that
        // means "only these" or "these, the rest faded" is the map's policy,
        // not the layer's, so the same input serves both readings: as a filter
        // it is ANDed into the layer's own filter, as a dim it becomes the
        // predicate the opacity below branches on while the filter stays put.
        const { userFilter: selection, userFilterLayerPattern } = layer as {
          userFilter?: unknown[] | null;
          userFilterLayerPattern?: string;
        };
        const dimming =
          selection &&
          presentsFilterAsDim(
            filterPresentation,
            layer.carmaLayerId ?? layer.name
          );
        const userFilter = dimming ? null : selection;
        const userDim = dimming
          ? {
              predicate: selection as unknown[],
              dimOpacity: filterPresentation!.dimOpacity,
            }
          : null;
        // A clustered GeoJSON source takes the filter itself, see
        // applyFilterToClusteredSources in @carma-mapping/components: as a
        // layer filter the clusters would keep counting hidden features, or
        // vanish because a cluster has none of the filtered properties
        const matchesUserFilterLayer = (styleLayerId: string) =>
          !userFilterLayerPattern ||
          styleLayerId
            .toLowerCase()
            .includes(userFilterLayerPattern.toLowerCase());
        const clusteredFilterSources = new Set<string>(
          (additionalStyle.layers as LayerSpecification[])
            .filter((styleLayer) => matchesUserFilterLayer(styleLayer.id))
            .map((styleLayer) => (styleLayer as { source?: string }).source)
            .filter((src): src is string => {
              const srcDef = src
                ? namespacedSources[sourceRename[src]]
                : undefined;
              return (
                srcDef?.type === "geojson" &&
                Boolean((srcDef as GeoJSONSourceSpecification).cluster)
              );
            })
        );
        if (userFilter) {
          clusteredFilterSources.forEach((src) => {
            const srcDef = namespacedSources[
              sourceRename[src]
            ] as GeoJSONSourceSpecification;
            namespacedSources[sourceRename[src]] = {
              ...srcDef,
              filter: (srcDef.filter
                ? ["all", srcDef.filter, userFilter]
                : userFilter) as never,
            };
          });
        }
        additionalStyle.layers = additionalStyle.layers.map(
          (styleLayer: LayerSpecification) => {
            const styleLayerMetadata = (
              styleLayer as LayerSpecification & {
                metadata?: Record<string, unknown>;
              }
            ).metadata;
            const src = (styleLayer as { source?: string }).source;
            const origFilter =
              (styleLayer as { filter?: unknown[] }).filter ?? null;
            // only the layers the filter buttons are meant for, the other
            // layers of the style may not even carry the filtered property
            // (applies to the dim as well: a layer without the property would
            // fail the predicate and be faded entirely)
            const matchesUserFilter = matchesUserFilterLayer(styleLayer.id);
            const onClusteredFilterSource =
              !!src && clusteredFilterSources.has(src);
            const layerUserFilter =
              matchesUserFilter && !onClusteredFilterSource ? userFilter : null;
            // a cluster cannot be told apart by the predicate, so it stays
            // undimmed and only the single features fade
            const layerUserDim =
              !matchesUserFilter || !userDim
                ? null
                : onClusteredFilterSource
                ? {
                    ...userDim,
                    predicate: [
                      "any",
                      ["has", "point_count"],
                      userDim.predicate,
                    ],
                  }
                : userDim;
            let bakedFilter: unknown[] | null = origFilter;
            if (layerUserFilter) {
              bakedFilter = origFilter
                ? (["all", origFilter, layerUserFilter] as unknown[])
                : (layerUserFilter as unknown[]);
            }
            return {
              ...styleLayer,
              id: `${layerId}-${styleLayer.id}`,
              ...(src && sourceRename[src]
                ? { source: sourceRename[src] }
                : {}),
              ...(layerUserFilter ? { filter: bakedFilter as never } : {}),
              metadata: {
                ...withTerrainProviderMetadata(
                  styleLayerMetadata,
                  providesTerrain,
                  additionalStyle.metadata as
                    | Record<string, unknown>
                    | undefined
                ),
                "z-index": index,
                "layer-id": layerId,
                // What the layer bar's slider asks of this layer. A 2D layer
                // gets it baked into its paint properties just below, but a
                // layer that only carries a 3D configuration has no paint to
                // bake it into, so it travels here as well.
                "layer-opacity": layer.opacity ?? 1,
                // the catalog id, which is what the layer apis speak;
                // "layer-id" above is the style's own name for the layer
                ...(layer.carmaLayerId
                  ? { "carma-layer-id": layer.carmaLayerId }
                  : {}),
                ...(layerUserFilter ? { originalFilter: origFilter } : {}),
              },
              paint: {
                ...styleLayer.paint,
                ...(() => {
                  if (styleLayer.id.toLowerCase().includes("selection"))
                    return {};
                  // Symbol layers need both text-opacity and icon-opacity,
                  // circle layers their stroke as well as their fill
                  const props =
                    styleLayer.type === "symbol"
                      ? ["text-opacity", "icon-opacity"]
                      : styleLayer.type === "circle"
                      ? ["circle-opacity", "circle-stroke-opacity"]
                      : ([getPaintProperty(styleLayer)].filter(
                          Boolean
                        ) as string[]);
                  if (props.length === 0) return {};
                  const layerOpacity = layer.opacity ?? 1;
                  // A layer may ask for its opacity changes to be animated. The
                  // whole style is rebuilt and diffed on every change here, so
                  // the duration has to travel with the layer as a paint
                  // property; MapLibre picks it up when the diff moves the
                  // opacity. Absent, its own default applies.
                  const transitionSpec = toOpacityTransitionSpec(
                    layer.opacityTransition
                  );
                  const result: Record<string, unknown> = {};
                  for (const prop of props) {
                    // `??`, not `||`: a style's deliberate 0 (e.g. an invisible
                    // click target) must stay 0 and not become fully opaque
                    const baseOpacity =
                      (styleLayer.paint as Record<string, unknown>)?.[prop] ??
                      1;
                    const baked = scaleOpacity(baseOpacity, layerOpacity);
                    // The dim wraps whatever the slider already produced, so it
                    // composes with the layer's opacity instead of replacing it
                    // and never makes a value less legal than it was: a curve it
                    // cannot wrap comes back null and stays undimmed.
                    const dimmed = layerUserDim
                      ? buildDimExpression(
                          baked,
                          layerUserDim.predicate,
                          layerUserDim.dimOpacity
                        )
                      : null;
                    result[prop] = dimmed ?? baked;
                    if (transitionSpec) {
                      result[`${prop}-transition`] = transitionSpec;
                    }
                  }
                  return result;
                })(),
                ...prefixSpriteImages(
                  spriteNamespace,
                  styleLayer.paint as Record<string, unknown> | undefined,
                  SPRITE_IMAGE_PAINT_PROPERTIES
                ),
              },
              layout: {
                ...(
                  styleLayer as LayerSpecification & {
                    layout?: Record<string, unknown>;
                  }
                ).layout,
                ...prefixSpriteImages(
                  spriteNamespace,
                  (
                    styleLayer as LayerSpecification & {
                      layout?: Record<string, unknown>;
                    }
                  ).layout,
                  SPRITE_IMAGE_LAYOUT_PROPERTIES
                ),
              },
            };
          }
        );

        style.sources = { ...style.sources, ...namespacedSources };
        const beneathIndex = layer.beneathBaseLayerId
          ? style.layers!.findIndex(
              (styleLayer) => styleLayer.id === layer.beneathBaseLayerId
            )
          : -1;
        if (beneathIndex >= 0) {
          style.layers = [
            ...style.layers!.slice(0, beneathIndex),
            ...additionalStyle.layers,
            ...style.layers!.slice(beneathIndex),
          ];
          for (const added of additionalStyle.layers) {
            beneathLayerIds.add(added.id);
          }
        } else {
          style.layers = [...style.layers!, ...additionalStyle.layers];
        }
        recordSources(
          Object.keys(namespacedSources),
          readBootStyle(
            additionalStyle,
            typeof layer.style === "string" ? layer.style : undefined
          )
        );

        // Global state the style declares, with the host's current values as
        // defaults. It is map wide, so the names have to be unique across
        // styles (the filter buttons prefix theirs with the layerPattern).
        const declaredState = additionalStyle.state as
          | StateSpecification
          | undefined;
        if (declaredState) {
          const { userGlobalState } = layer as {
            userGlobalState?: Record<string, unknown>;
          };
          style.state = { ...style.state };
          for (const [name, declaration] of Object.entries(declaredState)) {
            style.state[name] =
              userGlobalState && name in userGlobalState
                ? { ...declaration, default: userGlobalState[name] }
                : declaration;
          }
        }

        // Adopt glyphs from the first vector style that provides them
        // (unless explicitly set via the glyphs option)
        if (!style.glyphs && additionalStyle.glyphs) {
          style.glyphs = additionalStyle.glyphs;
        }
      } else if (layer.type === "geojson") {
        const transformedData = fetched.data;
        const sourceId = makeUniqueId(getGeoJsonSourceId(layer.name));
        const colorProperty = layer.colorProperty ?? "schrift";
        // The poi icons come from the default sprite, namespaced like the
        // images of every vector style
        const spriteNamespace = resolveSpriteNamespace(defaultSprite, sourceId);
        registerSprites(spriteNamespace);

        // Get unique colors from the geojson features
        const uniqueColors: string[] = Array.from(
          new Set(
            (transformedData.features as GeoJSON.Feature[])
              .map(
                (f) =>
                  (f.properties as Record<string, unknown>)?.[colorProperty]
              )
              .filter((color): color is string => typeof color === "string")
          )
        );

        // Store metadata for pie chart rendering
        geoJsonMetadata.push({ sourceId, uniqueColors });

        // Add the GeoJSON source with optional cluster properties for pie charts
        const sourceConfig: GeoJSONSourceSpecification = {
          type: "geojson",
          data: transformedData,
          ...(layer.promoteId ? { promoteId: layer.promoteId } : {}),
        };

        if (clusteringEnabled) {
          sourceConfig.cluster = true;
          sourceConfig.clusterMaxZoom = 16;
          sourceConfig.clusterRadius = 40;
          sourceConfig.clusterProperties = Object.fromEntries(
            uniqueColors.map((color) => [
              color,
              ["+", ["case", ["==", ["get", colorProperty], color], 1, 0]],
            ])
          );
        }

        style.sources = {
          ...style.sources,
          [sourceId]: sourceConfig as SourceSpecification,
        };

        // Add layers for the GeoJSON source
        const geoJsonLayers: LayerSpecification[] = [];

        // Only add cluster layer if clustering is enabled
        if (clusteringEnabled) {
          geoJsonLayers.push({
            id: `${sourceId}-clusters`,
            type: "circle",
            source: sourceId,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "rgba(0,0,0,0)", // Transparent - pie chart markers will be used instead
              "circle-radius": 20,
            },
          });
        }

        geoJsonLayers.push({
          id: `${sourceId}-images-selection`,
          type: "symbol",
          source: sourceId,
          minzoom: 9,
          maxzoom: 24,
          layout: {
            visibility: "visible",
            "symbol-z-order": "source",
            "symbol-sort-key": ["get", "geographicidentifier"],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-size": ["interpolate", ["linear"], ["zoom"], 9, 0.32, 24, 1],
            "icon-padding": 0,
            "icon-image": prefixImageExpression(
              spriteNamespace,
              "Icon_Full#4892F0"
            ) as string,
          },
          paint: {
            "icon-opacity": [
              "case",
              ["boolean", ["feature-state", "selected"], false],
              1,
              0,
            ],
          },
        });

        geoJsonLayers.push({
          id: `${sourceId}-poi-images`,
          type: "symbol",
          source: sourceId,
          minzoom: 0,
          maxzoom: 24,
          filter: ["!", ["has", "point_count"]],
          layout: {
            visibility: "visible",
            "symbol-z-order": "source",
            "symbol-sort-key": ["get", "geographicidentifier"],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              9,
              0.32,
              24,
              0.8,
            ],
            "icon-padding": 0,
            "icon-image": prefixImageExpression(spriteNamespace, [
              "concat",
              ["get", "signatur"],
              ["get", "schrift"],
            ]) as ExpressionSpecification,
          },
          paint: {
            "icon-color": ["get", "schrift"],
          },
        });

        geoJsonLayers.push({
          id: `${sourceId}-poi-labels`,
          type: "symbol",
          source: sourceId,
          filter: ["!", ["has", "point_count"]],
          minzoom: 16,
          maxzoom: 24,
          layout: {
            "text-field": ["get", "geographicidentifier"],
            "text-font": ["Open Sans Semibold"],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "text-size": 12,
            "text-offset": [
              "interpolate",
              ["linear"],
              ["zoom"],
              17,
              ["literal", [0, 1.3]],
              24,
              ["literal", [0, 2]],
            ],
            "text-anchor": "top",
            "text-allow-overlap": true,
            "text-rotation-alignment": "viewport",
          },
          paint: {
            "text-halo-color": "#FFFFFF",
            "text-halo-width": 5,
            "text-color": ["get", "schrift"],
            "text-opacity": 1,
          },
        });

        style.layers = [...style.layers!, ...geoJsonLayers];
        recordSources([sourceId]);
      } else if (layer.type === "wms" || layer.type === "wmts") {
        const sanitized = layer.layers.replace(/[^a-zA-Z0-9]/g, "-");
        const id = makeUniqueId(sanitized);
        const sourceId = `source-${id}`;
        const version = layer.version || "1.1.1";
        const crsParam = version >= "1.3.0" ? "crs" : "srs";
        const isWmts = layer.type === "wmts";

        if (layer.nonTiled) {
          style.sources[sourceId] = createNonTiledImageSource();
          style.layers.push({
            id: id,
            type: "raster",
            source: sourceId,
            paint: {
              "raster-opacity": layer.opacity ?? 1,
              ...(toOpacityTransitionSpec(
                "opacityTransition" in layer
                  ? layer.opacityTransition
                  : undefined
              )
                ? {
                    "raster-opacity-transition": toOpacityTransitionSpec(
                      "opacityTransition" in layer
                        ? layer.opacityTransition
                        : undefined
                    ),
                  }
                : {}),
              ...("rasterPaint" in layer ? layer.rasterPaint : undefined),
            },
            metadata: {
              "z-index": index,
              "layer-id": id,
              ...(layer.carmaLayerId
                ? { "carma-layer-id": layer.carmaLayerId }
                : {}),
              ...createNonTiledMetadata({
                url: layer.url,
                layers: layer.layers,
                styles: layer.styles,
                version: layer.version,
                format: layer.format,
                transparent: layer.transparent,
                isWmts,
              }),
            },
          });
          recordSources([sourceId]);
          continue;
        }

        const querySep = layer.url.endsWith("?")
          ? ""
          : layer.url.includes("?")
          ? "&"
          : "?";
        style.sources[sourceId] = {
          type: "raster",
          tiles: [
            `${
              layer.url
            }${querySep}service=WMS&version=${version}&request=GetMap&layers=${
              layer.layers
            }&styles=${layer.styles || ""}&format=${
              layer.format || "image/png"
            }&transparent=${layer.transparent ? "true" : "false"}${
              isWmts ? "&type=wmts" : ""
            }&width=${layer.tileSize ?? 256}&height=${
              layer.tileSize ?? 256
            }&${crsParam}=EPSG:3857&bbox={bbox-epsg-3857}`,
          ],
          tileSize: layer.tileSize ?? 256,
          ...(layer.attribution ? { attribution: layer.attribution } : {}),
        };

        style.layers.push({
          id: id,
          type: "raster",
          source: sourceId,
          ...(layer.minZoom !== undefined ? { minzoom: layer.minZoom } : {}),
          paint: {
            "raster-opacity": layer.opacity ?? 1,
            ...(toOpacityTransitionSpec(
              "opacityTransition" in layer ? layer.opacityTransition : undefined
            )
              ? {
                  "raster-opacity-transition": toOpacityTransitionSpec(
                    "opacityTransition" in layer
                      ? layer.opacityTransition
                      : undefined
                  ),
                }
              : {}),
            ...("rasterPaint" in layer ? layer.rasterPaint : undefined),
          },
          metadata: {
            "z-index": index,
            "layer-id": id,
            ...(layer.carmaLayerId
              ? { "carma-layer-id": layer.carmaLayerId }
              : {}),
          },
        });
        recordSources([sourceId]);
      } else if (layer.type === "tiles") {
        const sanitized = layer.name.replace(/[^a-zA-Z0-9]/g, "-");
        const id = makeUniqueId(sanitized);
        const sourceId = `source-${id}`;

        style.sources[sourceId] = {
          type: "raster",
          tiles: [layer.url],
          tileSize: layer.tileSize ?? 256,
          ...(layer.maxZoom !== undefined ? { maxzoom: layer.maxZoom } : {}),
          ...(layer.attribution ? { attribution: layer.attribution } : {}),
        };

        style.layers.push({
          id: id,
          type: "raster",
          source: sourceId,
          ...(layer.minZoom !== undefined ? { minzoom: layer.minZoom } : {}),
          paint: {
            "raster-opacity": layer.opacity ?? 1,
            ...(toOpacityTransitionSpec(
              "opacityTransition" in layer ? layer.opacityTransition : undefined
            )
              ? {
                  "raster-opacity-transition": toOpacityTransitionSpec(
                    "opacityTransition" in layer
                      ? layer.opacityTransition
                      : undefined
                  ),
                }
              : {}),
            ...("rasterPaint" in layer ? layer.rasterPaint : undefined),
          },
          metadata: {
            "z-index": index,
            "layer-id": id,
          },
        });
        recordSources([sourceId]);
      }
      // COG layers are handled separately via map.addSource/addLayer after setStyle
    }
  }

  if ((customSprites as Array<{ id: string; url: string }>).length > 0) {
    style.sprite = customSprites;
  }

  if (selectionOnTop) {
    // the background style and the vector backgrounds beneath it keep their
    // order; only the other added layers are lifted
    const baseLayerIds = new Set((baseStyle.layers ?? []).map((l) => l.id));
    const isLowerLayer = (styleLayer: LayerSpecification) =>
      baseLayerIds.has(styleLayer.id) || beneathLayerIds.has(styleLayer.id);
    const lowerLayers = style.layers.filter(isLowerLayer);
    const addedLayers = style.layers.filter(
      (styleLayer) => !isLowerLayer(styleLayer)
    );
    const isSelectionLayer = (styleLayer: LayerSpecification) =>
      styleLayer.id.toLowerCase().includes("selection");
    const isPointLayer = (styleLayer: LayerSpecification) =>
      styleLayer.type === "symbol" || styleLayer.type === "circle";
    const sourceKeyOf = (styleLayer: LayerSpecification) =>
      "source" in styleLayer
        ? `${styleLayer.source}|${styleLayer["source-layer"] ?? ""}`
        : null;

    // A point selection only shows with its signature on top of it, so a
    // selected point lifts as a whole: its selection layer moves up, and every
    // icon/label layer of the same source gets a copy up there that only draws
    // the selected feature. The originals keep their place for the rest.
    const pointSelectionSources = new Set(
      addedLayers
        .filter((l) => isPointLayer(l) && isSelectionLayer(l))
        .map(sourceKeyOf)
    );
    const selectedOnly = ["boolean", ["feature-state", "selected"], false];
    const copyForSelected = (
      styleLayer: LayerSpecification
    ): LayerSpecification | null => {
      const opacityProps =
        styleLayer.type === "symbol"
          ? ["text-opacity", "icon-opacity"]
          : ["circle-opacity", "circle-stroke-opacity"];
      const paint: Record<string, unknown> = {
        ...(styleLayer as { paint?: Record<string, unknown> }).paint,
      };
      for (const prop of opacityProps) {
        const gated = buildDimExpression(paint[prop], selectedOnly, 0);
        if (gated === null) {
          // an opacity curve that cannot be gated would show every feature
          return null;
        }
        paint[prop] = gated;
      }
      const layout: Record<string, unknown> = {
        ...(styleLayer as { layout?: Record<string, unknown> }).layout,
      };
      if (styleLayer.type === "symbol") {
        // the hidden copies must not push other symbols out of the placement
        layout["icon-allow-overlap"] = true;
        layout["icon-ignore-placement"] = true;
        layout["text-allow-overlap"] = true;
        layout["text-ignore-placement"] = true;
      }
      return {
        ...styleLayer,
        id: `${styleLayer.id}-selected-on-top`,
        paint,
        layout,
      } as LayerSpecification;
    };
    const liftedPointLayers = addedLayers.flatMap((styleLayer) => {
      if (
        !isPointLayer(styleLayer) ||
        !pointSelectionSources.has(sourceKeyOf(styleLayer))
      ) {
        return [];
      }
      if (isSelectionLayer(styleLayer)) {
        return [styleLayer];
      }
      const copy = copyForSelected(styleLayer);
      return copy ? [copy] : [];
    });

    // a hatched selection is meant to sit inside its layer's stack, so pattern
    // selection layers keep their place
    const isPatternLayer = (styleLayer: LayerSpecification) => {
      const paint = (styleLayer as { paint?: Record<string, unknown> }).paint;
      return (
        paint?.["fill-pattern"] !== undefined ||
        paint?.["line-pattern"] !== undefined
      );
    };
    const isLiftedAreaSelection = (styleLayer: LayerSpecification) =>
      !isPointLayer(styleLayer) &&
      isSelectionLayer(styleLayer) &&
      !isPatternLayer(styleLayer);
    style.layers = [
      ...lowerLayers,
      ...addedLayers.filter(
        (styleLayer) =>
          !isLiftedAreaSelection(styleLayer) &&
          !(isPointLayer(styleLayer) && isSelectionLayer(styleLayer))
      ),
      ...addedLayers.filter(isLiftedAreaSelection),
      ...liftedPointLayers,
    ];
  }

  failedLayerIds.push(...dropInvalidLayers(style, layerSources));

  setForcedCachePrefixes(forcedCachePrefixes);
  return { style, geoJsonMetadata, layerSources, failedLayerIds };
};
