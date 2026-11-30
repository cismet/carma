// Best-effort mapping of the BelIS MapLibre layer model onto the engine-
// agnostic PrintInputLayer shape consumed by @carma-mapping/print-core.
//
// The core's getPrintLayers then turns these into MapFish layers:
//   - wms / wmts  -> WMS GetMap against `url` with `layers`
//   - vector      -> tgl4printing WMS keyed by getStyleName(style)
//
// The Fachobjekt data layers (Leuchten, Standorte, …) are NOT printed via the
// on-screen styleY/brand.new styles: those draw white for the dark map and are
// invisible on the white page. Instead each *visible* category is printed via
// its own colored belis4print style, so the print mirrors the on-map filter
// toggles (category + Leitungstyp sub-type + regular/brandnew source).

import type { Map as MaplibreMap, GeoJSONFeature } from "maplibre-gl";

import type { PrintInputLayer } from "@carma-mapping/print-core";
import {
  createBelisInlinePrintStyle,
  type BelisPrintFeature,
} from "@carma-mapping/print-core";
import { buildInlineVectorStyle } from "@carma-mapping/print-core/maplibre";
import type { StyleLayerLike } from "@carma-mapping/print-core/maplibre";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";
import { slugifyUrl } from "@carma-mapping/engines/maplibre";
import { buildFeatureStateTarget } from "@carma-mapping/utils";

import {
  additionalLayerConfigs,
  backgroundLayerConfigs,
  BELIS_PRINT_CATEGORY_BASENAMES,
  BELIS_PRINT_CATEGORY_ORDER,
  BELIS_SOURCE_LAYERS,
  leitungstypSlug,
  printCategoryStyleUrl,
} from "../config/mapLayerConfigs";
import type { LayerEntry } from "../config/mapLayerConfigs";

/** Bounding box [west, south, east, north] in WGS84. */
type Bbox = [number, number, number, number];

// Not GeoJSON-inlinable: kept as-is from the live style.
const PASSTHROUGH_TYPES = new Set(["raster", "hillshade", "background"]);
// Higher raster zooms (e.g. basemap.de hillshade WMS) fail on the print server.
const PRINT_RASTER_MAXZOOM = 19;

type StyleLayer = StyleLayerLike & { id: string; type: string };

/**
 * Print a vector layer like the Fachobjekte: its live style layers plus the
 * loaded features inside the print bbox as one inline GeoJSON style. Raster and
 * background layers keep their original source.
 */
const buildInlineVectorLayer = (
  map: MaplibreMap,
  styleUrl: string,
  bbox: Bbox | undefined,
  opacity: number
): PrintInputLayer | null => {
  const layerId = slugifyUrl(styleUrl);
  const ownLayer = (sl: StyleLayerLike) => sl.metadata?.["layer-id"] === layerId;
  const inlineStyle = buildInlineVectorStyle(map, {}, bbox, true, {
    styleLayerFilter: (sl) => ownLayer(sl) && !PASSTHROUGH_TYPES.has(sl.type),
  });
  if (!inlineStyle) return null;

  const live = map.getStyle() as unknown as {
    sources: Record<string, { type?: string; maxzoom?: number }>;
    layers: StyleLayer[];
  };
  const inlineLayers = new Map(
    (inlineStyle.layers as StyleLayer[]).map((l) => [l.id, l])
  );
  const sources = inlineStyle.sources as Record<string, unknown>;
  const layers: StyleLayer[] = [];
  for (const l of live.layers) {
    if (!ownLayer(l)) continue;
    if (!PASSTHROUGH_TYPES.has(l.type)) {
      const inlined = inlineLayers.get(l.id);
      if (inlined) layers.push(inlined);
      continue;
    }
    if (typeof l.source === "string") {
      const src = live.sources[l.source];
      if (!src) continue;
      sources[l.source] =
        src.type === "raster" && (src.maxzoom ?? 22) > PRINT_RASTER_MAXZOOM
          ? { ...src, maxzoom: PRINT_RASTER_MAXZOOM }
          : src;
    }
    layers.push(l);
  }

  return {
    visible: true,
    layerType: "inline",
    inlineStyle: { ...inlineStyle, sources, layers },
    opacity,
  };
};

const toInputLayer = (
  layer: LibreLayer,
  fallbackOpacity: number,
  map?: MaplibreMap,
  bbox?: Bbox
): PrintInputLayer | null => {
  switch (layer.type) {
    case "wms":
    case "wmts":
      return {
        visible: true,
        layerType: layer.type,
        url: layer.url,
        layers: layer.layers,
        opacity: layer.opacity ?? fallbackOpacity,
      };
    case "vector": {
      // Inline StyleSpecification objects carry no style name/URL to derive
      // a tgl4printing style from; only string styles are printable.
      if (typeof layer.style !== "string") {
        return null;
      }
      const inline = map
        ? buildInlineVectorLayer(
            map,
            layer.style,
            bbox,
            layer.opacity ?? fallbackOpacity
          )
        : null;
      if (inline) return inline;
      return {
        visible: true,
        layerType: "vector",
        style: layer.style,
        props: { style: layer.style },
        opacity: layer.opacity ?? fallbackOpacity,
      };
    }
    // geojson / cog layers have no MapFish equivalent here.
    default:
      return null;
  }
};

const expand = (entry: LibreLayer | LibreLayer[]): LibreLayer[] =>
  Array.isArray(entry) ? entry : [entry];

interface Leitungstyp {
  id: number;
  bezeichnung?: string;
}

/**
 * The ONLY raw feature properties the inline print style (belisPrintStyle.ts)
 * reads via ["get", …]. `sourceLayer`, `id`, `highlighted`, `selected` and
 * `selectionInNeighborhood` are set explicitly/from feature-state below, so
 * they are NOT copied from here. Everything else on the vector-tile / geojson
 * feature is dead weight in the request body — embedding the full record
 * overflows the print server (HTTP 413 "Payload Too Large"), so we copy only
 * these keys.
 */
const PRINT_STYLE_PROPERTY_KEYS = [
  "bezeichnung", // leitungen line color + Leitungstyp sub-filter
  "leuchten_count", // leuchten / standorte icon variant
  "lfd_nummer", // standorte label text
] as const;

/**
 * Resolve which Leitungen print-style basenames to use, mirroring the on-map
 * Leitungstyp filter (applyLeitungenFilter):
 *   - all types enabled (or none explicitly set) -> the combined "leitungen"
 *   - a subset enabled -> one "leitungen.<slug>" per enabled Leitungstyp
 *   - key table not loaded yet -> fall back to the combined style
 */
const resolveLeitungenBasenames = (
  enabledLeitungstypen: Record<number, boolean>,
  leitungstypen: Leitungstyp[]
): string[] => {
  if (!leitungstypen || leitungstypen.length === 0) return ["leitungen"];

  const noneExplicitlySet = Object.keys(enabledLeitungstypen).length === 0;
  const allEnabled = leitungstypen.every(
    (t) => enabledLeitungstypen[t.id] !== false
  );
  if (allEnabled || noneExplicitlySet) return ["leitungen"];

  return leitungstypen
    .filter((t) => enabledLeitungstypen[t.id] !== false && t.bezeichnung)
    .map((t) => `leitungen.${leitungstypSlug(t.bezeichnung as string)}`);
};

/**
 * Resolve which Leitungstyp bezeichnungen may print, mirroring the on-map
 * Leitungstyp filter (applyLeitungenFilter):
 *   - key table not loaded, all types enabled, or none explicitly set
 *     -> null ("no filter"; every Leitung prints)
 *   - a subset enabled -> a Set of the enabled bezeichnungen; a Leitung prints
 *     only when its `bezeichnung` property is in the set.
 */
const resolveLeitungenAllowedNames = (
  enabledLeitungstypen: Record<number, boolean>,
  leitungstypen: Leitungstyp[]
): Set<string> | null => {
  if (!leitungstypen || leitungstypen.length === 0) return null;

  const noneExplicitlySet = Object.keys(enabledLeitungstypen).length === 0;
  const allEnabled = leitungstypen.every(
    (t) => enabledLeitungstypen[t.id] !== false
  );
  if (allEnabled || noneExplicitlySet) return null;

  return new Set(
    leitungstypen
      .filter((t) => enabledLeitungstypen[t.id] !== false && t.bezeichnung)
      .map((t) => t.bezeichnung as string)
  );
};

/**
 * Build the print-style basenames for every visible Fachobjekt category, in
 * bottom -> top draw order. A category contributes only when its filter toggle
 * is on (missing/true = on, matching the on-map behaviour).
 */
const buildVisibleCategoryBasenames = (params: {
  enabledCategoryFilters: Record<string, boolean>;
  enabledLeitungstypen: Record<number, boolean>;
  leitungstypen: Leitungstyp[];
}): string[] => {
  const { enabledCategoryFilters, enabledLeitungstypen, leitungstypen } =
    params;

  const out: string[] = [];
  for (const key of BELIS_PRINT_CATEGORY_ORDER) {
    if (enabledCategoryFilters[key] === false) continue;
    if (key === "leitungen") {
      out.push(...resolveLeitungenBasenames(enabledLeitungstypen, leitungstypen));
    } else {
      const basename = BELIS_PRINT_CATEGORY_BASENAMES[key];
      if (basename) out.push(basename);
    }
  }
  return out;
};

/**
 * Source-layer name -> on-map category filter key. Mostly identity; only
 * schaltstelle (layer, singular) vs schaltstellen (filter, plural) differ.
 */
const SOURCE_LAYER_TO_FILTER_KEY: Record<string, string> = {
  leuchten: "leuchten",
  standorte: "standorte",
  mauerlaschen: "mauerlaschen",
  schaltstelle: "schaltstellen",
  leitungen: "leitungen",
  abzweigdosen: "abzweigdosen",
};

/** Visit every [lng, lat] position in an arbitrarily-nested coordinate array. */
const eachPosition = (
  coords: unknown,
  cb: (x: number, y: number) => void
): void => {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === "number" && typeof coords[1] === "number") {
    cb(coords[0] as number, coords[1] as number);
    return;
  }
  for (const c of coords) eachPosition(c, cb);
};

interface GeomStats {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** vertex count — used to keep the richest of several tile-clipped copies. */
  n: number;
}

const geometryStats = (geometry: GeoJSON.Geometry): GeomStats => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let n = 0;
  eachPosition((geometry as { coordinates?: unknown }).coordinates, (x, y) => {
    n++;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  });
  return { minX, minY, maxX, maxY, n };
};

/** True when the geometry's bbox overlaps the print rectangle bbox. */
const statsIntersectBbox = (s: GeomStats, bbox: Bbox): boolean =>
  !(s.maxX < bbox[0] || s.minX > bbox[2] || s.maxY < bbox[1] || s.minY > bbox[3]);

/**
 * Assemble a single inline-geojson Fachobjekt print layer from the LIVE map:
 * query the currently-loaded features from the belis source(s), keep only those
 * inside the print rectangle, bake the selection / highlight / neighborhood
 * feature-state into their properties, and embed them into the self-contained
 * print style (see belisPrintStyle.ts).
 *
 * This replaces the per-category hosted belis4print styles: nothing is fetched
 * at render time, so brand-new (geojson-only) features are no longer blank, and
 * selection/highlight render because the print style reads them from properties.
 *
 * querySourceFeatures returns tile-clipped features, duplicated once per tile
 * across the whole loaded viewport — so we (a) clip to the print bbox and (b)
 * de-duplicate by id, keeping the copy with the most vertices. Without this the
 * request body overflows the print server (HTTP 413). The belis tiles are built
 * with --no-clipping, so every copy of a Leitung is whole. Only loaded tiles are
 * seen: the caller has to load the whole print area first (withPrintAreaLoaded).
 *
 * Brand-new features are taken from `brandnewFeatures` (the FeatureCollection
 * the app loaded) when given: the map cuts a geojson source into tiles itself,
 * so querying it would return clipped pieces of long Leitungen (wupp#4310).
 *
 * Returns null when there is nothing to print.
 *
 * NOTE: both the category-level filter toggles and the Leitungstyp sub-filter
 * are mirrored — a Leitung is only printed when its `bezeichnung` matches an
 * enabled Leitungstyp (see resolveLeitungenAllowedNames), just like the on-map
 * applyLeitungenFilter.
 */
export const buildBelisInlineFachobjekteLayer = (params: {
  map: MaplibreMap;
  /** Namespaced vector-tile source id (`${slugifyUrl(styleUrl)}::belis-source`). */
  namespacedSource: string;
  /** Namespaced brand-new geojson source id. */
  brandnewSource: string;
  enabledCategoryFilters: Record<string, boolean>;
  /** On-map Leitungstyp sub-filter (id -> enabled, missing/true = visible). */
  enabledLeitungstypen: Record<number, boolean>;
  /** Leitungstyp key table (id -> bezeichnung) for sub-variant matching. */
  leitungstypen: Leitungstyp[];
  regularEnabled: boolean;
  brandnewEnabled: boolean;
  /**
   * Whether on-map highlight mode is active. When true, only actually-
   * highlighted features stay full opacity and the rest are dimmed; when false,
   * every printed feature is marked highlighted (fully visible).
   */
  highlightingActive: boolean;
  /** Print rectangle bbox (WGS84); when set, only features inside are printed. */
  bbox?: Bbox;
  /**
   * The brand-new FeatureCollection's features as loaded by the app (stable
   * ids stamped). When given they replace querySourceFeatures on the brand-new
   * source, whose results are cut at the map's internal tile borders.
   */
  brandnewFeatures?: GeoJSON.Feature[];
}): PrintInputLayer | null => {
  const {
    map,
    namespacedSource,
    brandnewSource,
    enabledCategoryFilters,
    enabledLeitungstypen,
    leitungstypen,
    regularEnabled,
    brandnewEnabled,
    highlightingActive,
    bbox,
    brandnewFeatures,
  } = params;

  // key `${sourceLayer}:${id}` -> best (richest-geometry) copy seen so far.
  const byId = new Map<string, { feature: BelisPrintFeature; n: number }>();

  const categoryVisible = (sourceLayer: string): boolean => {
    const key = SOURCE_LAYER_TO_FILTER_KEY[sourceLayer] ?? sourceLayer;
    return enabledCategoryFilters[key] !== false;
  };

  // Leitungstyp sub-filter: null = print all Leitungen; otherwise a Leitung is
  // printed only when its `bezeichnung` is in the allowed set (mirrors the
  // on-map applyLeitungenFilter's `["in", ["get","bezeichnung"], …]`).
  const allowedLeitungenNames = resolveLeitungenAllowedNames(
    enabledLeitungstypen,
    leitungstypen
  );
  const leitungstypVisible = (
    sourceLayer: string,
    props: Record<string, unknown> | undefined
  ): boolean => {
    if (sourceLayer !== "leitungen" || allowedLeitungenNames === null)
      return true;
    return allowedLeitungenNames.has(props?.bezeichnung as string);
  };

  const readState = (
    source: string,
    sourceLayer: string | undefined,
    id: string | number | undefined
  ): Record<string, unknown> => {
    if (id == null) return {};
    try {
      return (
        (map.getFeatureState(
          buildFeatureStateTarget(map, { source, sourceLayer, id })
        ) as Record<string, unknown>) ?? {}
      );
    } catch {
      return {};
    }
  };

  const addFeature = (
    source: string,
    sourceLayer: string,
    f: Pick<GeoJSON.Feature, "id" | "geometry" | "properties">
  ): void => {
    if (!f.geometry) return;
    if (!leitungstypVisible(sourceLayer, f.properties ?? undefined)) return;
    const stats = geometryStats(f.geometry);
    if (bbox && !statsIntersectBbox(stats, bbox)) return;

    const id =
      f.id ?? (f.properties?.id as string | number | undefined) ?? undefined;
    const key = `${sourceLayer}:${id ?? ""}`;
    // Keep the copy with the most vertices (least tile-clipping); features with
    // no id can't be de-duped, so give each a unique key.
    const existing = byId.get(key);
    if (id != null && existing && existing.n >= stats.n) return;

    const st = readState(source, sourceLayer, id);
    const p = f.properties ?? {};
    // Copy ONLY the properties the print style actually reads (see
    // PRINT_STYLE_PROPERTY_KEYS) plus the category the layer filters read
    // (["get","sourceLayer"]). Embedding the full record overflows the print
    // server (HTTP 413). State flags are written ONLY when true — the style's
    // ["get", …] rules already treat a missing flag as false, so emitting
    // `false` is dead weight.
    const properties: Record<string, unknown> = {
      id: id ?? 0,
      sourceLayer,
      // Mirror the on-map highlight mode: with highlighting active, only the
      // actually-highlighted features stay full opacity and the rest are dimmed;
      // with it off, everything prints fully visible. The print style has no
      // global-state gate, so the dimming is driven purely by this property.
      highlighted: highlightingActive ? !!st.highlighted : true,
    };
    for (const k of PRINT_STYLE_PROPERTY_KEYS) {
      if (p[k] != null) properties[k] = p[k];
    }
    if (st.selected) properties.selected = true;
    if (st.selectionInNeighborhood) properties.selectionInNeighborhood = true;

    const feature: BelisPrintFeature = {
      id: id ?? 0,
      type: "Feature",
      sourceLayer,
      geometry: f.geometry,
      properties,
    };
    byId.set(id != null ? key : `${key}:${byId.size}`, { feature, n: stats.n });
  };

  // Regular (vector-tile) source: query per source-layer.
  if (regularEnabled && map.getSource(namespacedSource)) {
    for (const sl of BELIS_SOURCE_LAYERS) {
      if (!categoryVisible(sl)) continue;
      let feats: GeoJSONFeature[] = [];
      try {
        feats = map.querySourceFeatures(namespacedSource, { sourceLayer: sl });
      } catch {
        feats = [];
      }
      for (const f of feats) addFeature(namespacedSource, sl, f);
    }
  }

  // Brand-new (geojson) source: one flat source; category = properties._sourceLayer.
  if (brandnewEnabled && map.getSource(brandnewSource)) {
    let feats: Pick<GeoJSON.Feature, "id" | "geometry" | "properties">[] = [];
    if (brandnewFeatures) {
      feats = brandnewFeatures;
    } else {
      try {
        feats = map.querySourceFeatures(brandnewSource);
      } catch {
        feats = [];
      }
    }
    for (const f of feats) {
      // GeoJSON sources have no native source-layer; the brand-new pipeline
      // stamps the category into properties._sourceLayer (sourceLayerStamp).
      const sl = (f.properties?._sourceLayer as string) || "";
      if (!sl || !categoryVisible(sl)) continue;
      addFeature(brandnewSource, sl, f);
    }
  }

  if (byId.size === 0) return null;

  const features = Array.from(byId.values(), (v) => v.feature);
  return {
    visible: true,
    layerType: "inline",
    inlineStyle: createBelisInlinePrintStyle(features),
    opacity: 1,
  };
};

/**
 * Build the printable layer stack in draw order (bottom -> top):
 * active background, then active additional overlays, then the visible
 * Fachobjekt data layers. When `inlineFachobjekteLayer` is provided it is used
 * for the Fachobjekte (inline geojson, current selection baked in); otherwise
 * the legacy per-category belis4print vector styles are emitted as a fallback.
 * getPrintLayers reverses via unshift, so this order yields the Fachobjekte on
 * top of the overlays on top of the background.
 */
export const buildBelisPrintLayers = (params: {
  activeBackgroundLayer: string;
  backgroundLayerOpacities: Record<string, number>;
  activeAdditionalLayers: string[];
  additionalLayerOpacities: Record<string, number>;
  /** On-map category filter (missing/true = visible). */
  enabledCategoryFilters: Record<string, boolean>;
  /** On-map Leitungstyp sub-filter (id -> enabled, missing/true = visible). */
  enabledLeitungstypen: Record<number, boolean>;
  /** Leitungstyp key table (id -> bezeichnung) for sub-variant style lookup. */
  leitungstypen: Leitungstyp[];
  /** Source flavours visible on the map (default both on). */
  regularEnabled: boolean;
  brandnewEnabled: boolean;
  /**
   * When provided, a single inline-geojson Fachobjekt layer (built from the live
   * map via buildBelisInlineFachobjekteLayer) replaces the per-category hosted
   * belis4print vector styles. null means "nothing to print for Fachobjekte".
   */
  inlineFachobjekteLayer?: PrintInputLayer | null;
  /** Live map; when set, vector backgrounds/overlays are printed inline. */
  map?: MaplibreMap;
  bbox?: Bbox;
}): PrintInputLayer[] => {
  const {
    activeBackgroundLayer,
    backgroundLayerOpacities,
    activeAdditionalLayers,
    additionalLayerOpacities,
    enabledCategoryFilters,
    enabledLeitungstypen,
    leitungstypen,
    regularEnabled,
    brandnewEnabled,
    inlineFachobjekteLayer,
    map,
    bbox,
  } = params;
  const useInline = inlineFachobjekteLayer !== undefined;

  const out: PrintInputLayer[] = [];

  const pushEntry = (entry: LayerEntry | undefined, opacity: number) => {
    if (!entry) return;
    for (const libreLayer of expand(entry.layer)) {
      const mapped = toInputLayer(libreLayer, opacity, map, bbox);
      if (mapped)
        out.push(entry.internal ? { ...mapped, internal: true } : mapped);
    }
  };

  // Background (one active at a time).
  const bg = backgroundLayerConfigs[activeBackgroundLayer];
  pushEntry(bg, backgroundLayerOpacities[activeBackgroundLayer] ?? 1);

  // Additional overlays (any number active), in their activation order.
  for (const key of activeAdditionalLayers) {
    pushEntry(additionalLayerConfigs[key], additionalLayerOpacities[key] ?? 1);
  }

  // Preferred path: one inline-geojson layer with the live features + selection
  // baked in (nothing fetched at render time). undefined => caller didn't opt in
  // (use the legacy per-category styles); null => opted in but nothing to print.
  if (useInline) {
    if (inlineFachobjekteLayer) out.push(inlineFachobjekteLayer);
    return out;
  }

  // Legacy fallback: visible Fachobjekt categories, one colored print style per
  // category / Leitungstyp. Regular sits below its brandnew counterpart so
  // same-day edits stay visible; both only when the source is shown on the map.
  const basenames = buildVisibleCategoryBasenames({
    enabledCategoryFilters,
    enabledLeitungstypen,
    leitungstypen,
  });
  const pushPrintStyle = (url: string) => {
    out.push({
      visible: true,
      layerType: "vector",
      style: url,
      props: { style: url },
      opacity: 1,
    });
  };
  for (const basename of basenames) {
    if (regularEnabled) pushPrintStyle(printCategoryStyleUrl(basename, false));
    if (brandnewEnabled) pushPrintStyle(printCategoryStyleUrl(basename, true));
  }

  return out;
};
