import { useMemo } from "react";
import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import type { LeerstandFeatureCollection } from "../types/leerstand";
import type { DraftFeatureCollection } from "./useStoredDrafts";
import {
  byStatus,
  DRAFT_STYLE,
  STATUS_ORDER,
  STATUS_STYLE,
  statusSortKey,
} from "../helper/status";
import { DOT_IMAGE_RADIUS, dotImage } from "./useDotImages";

/** vector tile source with the ALKIS buildings (source layer `building`) */
export const ALKIS_SOURCE = "alkis_data";
/** GeoJSON source with the Leerstand points and the locally stored drafts */
export const LEERSTAND_SOURCE = "leerstaende";
/** name of the vector layer; the merged style prefixes source and layer ids with it */
export const LEERSTAND_LAYER_NAME = "leerstand";
export const LEERSTAND_CLUSTER_SOURCE = `${LEERSTAND_LAYER_NAME}::${LEERSTAND_SOURCE}`;
export const ALKIS_MERGED_SOURCE = `${LEERSTAND_LAYER_NAME}::${ALKIS_SOURCE}`;
/** the building footprints are drawn from this zoom on; below it a tap cannot tell a building from open ground */
export const BUILDING_MINZOOM = 15;

export const CLUSTER_COLORS = [
  ...STATUS_ORDER.map((s) => STATUS_STYLE[s].fill),
  DRAFT_STYLE.fill,
];

const NOT_CLUSTER: ExpressionSpecification = ["!", ["has", "point_count"]];
const IS_DRAFT: ExpressionSpecification = ["has", "draftId"];

const pointFill: ExpressionSpecification = [
  "case",
  IS_DRAFT,
  DRAFT_STYLE.fill,
  byStatus((s) => s.fill),
];

const CLUSTER_RADIUS: ExpressionSpecification = [
  "step",
  ["get", "point_count"],
  25,
  10,
  33,
  100,
  44,
  1000,
  69,
];

const EMPTY_FEATURE_COLLECTION: LeerstandFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

/** an edit draft stands in for the Leerstand it changes, so each is drawn and clustered once */
const mergeDrafts = (
  leerstaende: LeerstandFeatureCollection | undefined,
  drafts: DraftFeatureCollection | undefined
) => {
  const draftFeatures = drafts?.features ?? [];
  const edited = new Set(draftFeatures.map((f) => f.properties.leerstandId));
  return {
    type: "FeatureCollection" as const,
    features: [
      ...(leerstaende ?? EMPTY_FEATURE_COLLECTION).features.filter(
        (f) => !edited.has(f.properties.id)
      ),
      ...draftFeatures,
    ],
  };
};

/** zoom-dependent point radius, scaled by the symbol size setting (35 = unscaled) */
const circleRadius = (markerSymbolSize: number): ExpressionSpecification => [
  "interpolate",
  ["exponential", 1.75],
  ["zoom"],
  0,
  (3 * markerSymbolSize) / 35,
  16,
  (10 * markerSymbolSize) / 35,
  22,
  (26 * markerSymbolSize) / 35,
];

const circleStrokeWidth = (
  markerSymbolSize: number
): ExpressionSpecification => [
  "interpolate",
  ["exponential", 1.75],
  ["zoom"],
  0,
  (0.1 * markerSymbolSize) / 35,
  16,
  (4 * markerSymbolSize) / 35,
  22,
  (10 * markerSymbolSize) / 35,
];

const BUILDING_LAYERS_2D: LayerSpecification[] = [
  {
    id: "gebaeude_fill",
    type: "fill",
    source: ALKIS_SOURCE,
    "source-layer": "building",
    minzoom: BUILDING_MINZOOM,
    paint: {
      "fill-color": "#1565c0",
      "fill-opacity": 0.1,
    },
  },
  {
    id: "gebaeude_outlines",
    type: "line",
    source: ALKIS_SOURCE,
    "source-layer": "building",
    minzoom: BUILDING_MINZOOM,
    paint: {
      "line-color": "#000000",
      "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.05, 21, 2],
    },
  },
  {
    id: "gebaeude_selection",
    type: "line",
    source: ALKIS_SOURCE,
    "source-layer": "building",
    minzoom: 0,
    paint: {
      "line-color": "#3A7CEB",
      "line-opacity": [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        1,
        0,
      ],
      "line-width": 3,
    },
  },
];

/**
 * In 3D the footprints lie on the ground behind the LoD2 walls: a tap would
 * hit the footprint under the pixel, not the building in front. This layer
 * draws nothing and is never hit, it only keeps the ALKIS tiles loaded, so a
 * tap on a LoD2 building can look up its footprint.
 */
const BUILDING_LAYERS_3D: LayerSpecification[] = [
  {
    id: "gebaeude_lookup",
    type: "line",
    source: ALKIS_SOURCE,
    "source-layer": "building",
    filter: ["boolean", false],
    paint: { "line-opacity": 0 },
  },
];

const dotLayers2d = (markerSymbolSize: number): LayerSpecification[] => [
  {
    id: "leerstand-dots",
    type: "circle",
    source: LEERSTAND_SOURCE,
    filter: ["all", NOT_CLUSTER, ["!", IS_DRAFT]],
    minzoom: 0,
    maxzoom: 24,
    layout: {
      "circle-sort-key": statusSortKey,
    },
    paint: {
      "circle-radius": circleRadius(markerSymbolSize),
      "circle-color": byStatus((s) => s.fill),
      "circle-stroke-color": byStatus((s) => s.stroke),
      "circle-stroke-width": circleStrokeWidth(markerSymbolSize),
      "circle-opacity": 0.8,
      "circle-stroke-opacity": 1,
    },
  },
  {
    id: "leerstand-dots-selection",
    type: "circle",
    source: LEERSTAND_SOURCE,
    filter: ["all", NOT_CLUSTER, ["!", IS_DRAFT]],
    minzoom: 0,
    maxzoom: 24,
    paint: {
      "circle-radius": circleRadius(markerSymbolSize),
      "circle-color": "#3A7CEB",
      "circle-stroke-color": "#0D6759",
      "circle-stroke-width": circleStrokeWidth(markerSymbolSize),
      "circle-opacity": [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        0.8,
        0,
      ],
      "circle-stroke-opacity": [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        0.8,
        0,
      ],
    },
  },
  {
    id: "leerstand-draft-dots",
    type: "circle",
    source: LEERSTAND_SOURCE,
    filter: IS_DRAFT,
    paint: {
      "circle-radius": circleRadius(markerSymbolSize),
      "circle-color": DRAFT_STYLE.fill,
      "circle-stroke-color": DRAFT_STYLE.stroke,
      "circle-stroke-width": circleStrokeWidth(markerSymbolSize),
      "circle-opacity": 0.8,
      "circle-stroke-opacity": 1,
    },
  },
  {
    id: "leerstand-draft-dots-selection",
    type: "circle",
    source: LEERSTAND_SOURCE,
    filter: IS_DRAFT,
    paint: {
      "circle-radius": circleRadius(markerSymbolSize),
      "circle-color": "#3A7CEB",
      "circle-stroke-color": "#0D6759",
      "circle-stroke-width": circleStrokeWidth(markerSymbolSize),
      "circle-opacity": [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        0.8,
        0,
      ],
      "circle-stroke-opacity": [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        0.8,
        0,
      ],
    },
  },
];

/** unscaled: LibreMap applies the symbol size setting itself */
const DOT_ICON_LAYOUT = {
  "icon-size": [
    "interpolate",
    ["exponential", 1.75],
    ["zoom"],
    0,
    3.1 / DOT_IMAGE_RADIUS,
    16,
    14 / DOT_IMAGE_RADIUS,
    22,
    36 / DOT_IMAGE_RADIUS,
  ] as ExpressionSpecification,
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
};

/** Icons, because circles are drawn below the 3D buildings and the mesh. */
const DOT_LAYERS_3D: LayerSpecification[] = [
  {
    id: "leerstand-dots",
    type: "symbol",
    source: LEERSTAND_SOURCE,
    filter: ["all", NOT_CLUSTER, ["!", IS_DRAFT]],
    layout: {
      ...DOT_ICON_LAYOUT,
      "icon-image": byStatus((s) => dotImage(s.fill, s.stroke)),
      "symbol-sort-key": statusSortKey,
    },
  },
  {
    id: "leerstand-draft-dots",
    type: "symbol",
    source: LEERSTAND_SOURCE,
    filter: IS_DRAFT,
    layout: {
      ...DOT_ICON_LAYOUT,
      "icon-image": dotImage(DRAFT_STYLE.fill, DRAFT_STYLE.stroke),
    },
  },
  {
    id: "leerstand-dots-selection",
    type: "symbol",
    source: LEERSTAND_SOURCE,
    filter: NOT_CLUSTER,
    layout: {
      ...DOT_ICON_LAYOUT,
      "icon-image": dotImage("#3A7CEB", "#0D6759"),
    },
    paint: {
      "icon-opacity": [
        "case",
        ["boolean", ["feature-state", "selected"], false],
        1,
        0,
      ],
    },
  },
];

/**
 * Style for the single vector layer of the map, modelled on the tree style of
 * tz-baumbewirtschaftung: layers whose id contains "selection" are painted
 * through the `selected` feature state that LibreMap sets on a hit.
 * The building layers copy the ALKIS style at tiles.cismet.de/alkis. The
 * Leerstand points travel inline in the geojson source, so every reload of
 * the feature collection yields a new style and LibreMap re-merges it.
 */
export const useLeerstandStyle = (
  markerSymbolSize: number,
  clusteringEnabled: boolean,
  is3d: boolean,
  leerstaende?: LeerstandFeatureCollection,
  drafts?: DraftFeatureCollection
): StyleSpecification =>
  useMemo<StyleSpecification>(
    () => ({
      version: 8,
      sources: {
        [ALKIS_SOURCE]: {
          type: "vector",
          tiles: ["https://tiles.cismet.de/alkis/{z}/{x}/{y}.pbf"],
          minzoom: 9,
          maxzoom: 17,
        },
        [LEERSTAND_SOURCE]: {
          type: "geojson",
          data: mergeDrafts(leerstaende, drafts),
          cluster: clusteringEnabled,
          clusterMaxZoom: 16,
          clusterRadius: 40,
          clusterProperties: Object.fromEntries(
            CLUSTER_COLORS.map((color) => [
              color,
              ["+", ["case", ["==", pointFill, color], 1, 0]],
            ])
          ),
        },
      },
      layers: [
        ...(is3d ? BUILDING_LAYERS_3D : BUILDING_LAYERS_2D),
        {
          id: "leerstand-clusters",
          type: "circle",
          source: LEERSTAND_SOURCE,
          filter: ["has", "point_count"],
          paint: {
            "circle-radius": CLUSTER_RADIUS,
            "circle-color": "rgba(0,0,0,0)",
          },
        },
        ...(is3d ? DOT_LAYERS_3D : dotLayers2d(markerSymbolSize)),
      ],
    }),
    [markerSymbolSize, clusteringEnabled, is3d, leerstaende, drafts]
  );
