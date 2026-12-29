import type { LayerSpecification, Map as MaplibreMap } from "maplibre-gl";

// Keep the alternatives here while comparing them, independent of layer styles.
type SelectionStyle = "outline" | "glow" | "tint" | "tint-outline";
export const POLYGON_SELECTION: {
  colour: SelectionStyle;
  glass: SelectionStyle;
  roofOnly: boolean;
} = { colour: "outline", glass: "outline", roofOnly: true };

export const SELECTION_BLUE = "#3A7CEB";
export const tintsFill = (style: SelectionStyle) =>
  style === "tint" || style === "tint-outline";

type Target = { source: string; sourceLayer?: string; id?: string | number };
export type PolygonSelection = readonly Target[];

export const isSelected = (selection: PolygonSelection, feature: Target) =>
  feature.id != null &&
  selection.some(
    ({ source, sourceLayer, id }) =>
      source === feature.source &&
      sourceLayer === feature.sourceLayer &&
      id === feature.id
  );

// A click on a label can forward selection to a polygon in a different
// source-layer. Read those rows after the host has applied feature state.
export const polygonTargets = (
  map: MaplibreMap,
  primary: Target | null
): PolygonSelection => {
  if (primary?.id == null) return [];
  const targets = [primary];
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== "fill" || !map.getSource(layer.source)) continue;
    const target = {
      source: layer.source,
      sourceLayer: layer["source-layer"],
      id: primary.id,
    };
    if (!isSelected(targets, target) && map.getFeatureState(target)?.selected) {
      targets.push(target);
    }
  }
  return targets;
};

export const selectionStrokes = (style: SelectionStyle) => {
  if (style === "tint") return [];
  const outline = { width: 3, opacity: 1 };
  return style === "glow"
    ? [{ width: 14, opacity: 0.16 }, { width: 8, opacity: 0.36 }, outline]
    : [outline];
};

// The north-up picture has its own MapLibre instance and no feature state.
// Draw only the selected IDs, above the thematic paint, in both picture sizes.
export const selectionLayers = (
  layers: LayerSpecification[],
  selection: PolygonSelection,
  style = POLYGON_SELECTION.colour
): LayerSpecification[] => {
  const result: LayerSpecification[] = [];
  for (const { source, sourceLayer, id } of selection) {
    if (id == null) continue;
    const fill = layers.find(
      (layer) =>
        layer.type === "fill" &&
        layer.source === source &&
        layer["source-layer"] === sourceLayer
    );
    if (!fill) continue;
    const common = {
      source,
      ...(sourceLayer ? { "source-layer": sourceLayer } : {}),
      filter: ["==", ["id"], id] as ["==", ["id"], string | number],
    };
    if (tintsFill(style)) {
      result.push({
        ...common,
        id: "carma-polygon-tint-" + result.length,
        type: "fill",
        paint: { "fill-color": SELECTION_BLUE, "fill-opacity": 0.55 },
      });
    }
    for (const { width, opacity } of selectionStrokes(style)) {
      result.push({
        ...common,
        id: "carma-polygon-outline-" + result.length,
        type: "line",
        layout: { "line-join": "round" },
        paint: {
          "line-color": SELECTION_BLUE,
          "line-width": width,
          "line-opacity": opacity,
        },
      });
    }
  }
  return result;
};
