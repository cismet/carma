import { useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";
import {
  acquireSharedThreeScene,
  registerClickHitProvider,
} from "@carma-mapping/engines/maplibre";
import type { LngLat } from "../types/location";
import { pickRoofAltitudes, projectAtAltitude } from "../helper/roof";
import { DRAFT_STYLE, leerstandStatus, STATUS_STYLE } from "../helper/status";
import { LEERSTAND_CLUSTER_SOURCE } from "./useLeerstandStyle";

const SELECTED_COLORS = { fill: "#3A7CEB", stroke: "#0D6759" };
const TAP_COLORS = { fill: "#123b5e", stroke: "#ffffff" };
const TAP_RADIUS = 13;

/** distance from the roof to the middle of the dot, in dot radii */
const LIFT = 2.5;

interface Dot {
  key: string;
  lngLat: LngLat;
  feature?: maplibregl.GeoJSONFeature;
}

interface DrawnDot {
  dot: Dot;
  x: number;
  y: number;
  /** where the line meets the roof */
  footY: number;
  radius: number;
}

const createDot = (
  id: string | number,
  [lng, lat]: LngLat,
  feature?: maplibregl.GeoJSONFeature
): Dot => ({
  // rounded, the coordinates differ slightly between the zooms of the tiles
  key: `${id}|${lng.toFixed(5)}|${lat.toFixed(5)}`,
  lngLat: [lng, lat],
  feature,
});

/** outer radius, growing with the zoom as the circles do in 2D */
const dotRadius = (zoom: number, markerSymbolSize: number) => {
  const [fromZoom, toZoom, from, to] =
    zoom < 16 ? [0, 16, 3.1, 14] : [16, 22, 14, 36];
  const t = (1.75 ** (zoom - fromZoom) - 1) / (1.75 ** (toZoom - fromZoom) - 1);
  return ((from + Math.min(t, 1) * (to - from)) * markerSymbolSize) / 35;
};

const dotColors = (
  map: maplibregl.Map,
  feature: maplibregl.GeoJSONFeature | undefined
) => {
  if (!feature) return TAP_COLORS;
  const state = map.getFeatureState({
    source: LEERSTAND_CLUSTER_SOURCE,
    id: feature.id,
  });
  if (state?.selected) return SELECTED_COLORS;
  return feature.properties.draftId
    ? DRAFT_STYLE
    : STATUS_STYLE[leerstandStatus(feature.properties.nachnutzung_anlass_key)];
};

const paintDot = (
  ctx: CanvasRenderingContext2D,
  { x, y, footY, radius }: DrawnDot,
  { fill, stroke }: { fill: string; stroke: string }
) => {
  if (footY > y + radius) {
    for (const [color, width] of [
      ["#ffffff", 5],
      [stroke === "#ffffff" ? fill : stroke, 2.5],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, footY);
      ctx.lineTo(x, y + radius);
      ctx.stroke();
    }
  }
  const ringWidth = (radius * 4) / 14;
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius - ringWidth, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = ringWidth;
  ctx.beginPath();
  ctx.arc(x, y, radius - ringWidth / 2, 0, 2 * Math.PI);
  ctx.stroke();
};

/**
 * The Leerstand dots and the selected position above the roofs in 3D. Drawn on
 * a canvas, because MapLibre has no altitude per feature.
 */
export const useRoofDots = (
  map: maplibregl.Map | null,
  is3d: boolean,
  markerSymbolSize: number,
  tapPoint?: LngLat
) => {
  const latest = useRef({ markerSymbolSize, tapPoint });
  latest.current = { markerSymbolSize, tapPoint };
  const refresh = useRef<() => void>();

  useEffect(() => {
    if (!map || !is3d) return;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;left:0;top:0;pointer-events:none";
    map.getCanvas().after(canvas);
    const ctx = canvas.getContext("2d");
    const lease = acquireSharedThreeScene(map);

    const altitudes = new Map<string, number | undefined>();
    let dots: Dot[] = [];
    let drawn: DrawnDot[] = [];

    const measure = (targets: Dot[]) => {
      if (targets.length === 0) return;
      const roofs = pickRoofAltitudes(
        map,
        lease.layer,
        targets.map(({ lngLat }) => lngLat)
      );
      targets.forEach(({ key }, i) => {
        altitudes.set(key, roofs[i] ?? altitudes.get(key));
      });
    };

    const collect = () => {
      const byId = new Map<string | number, Dot>();
      for (const feature of map.querySourceFeatures(LEERSTAND_CLUSTER_SOURCE, {
        filter: ["!", ["has", "point_count"]],
      })) {
        // a point near a tile border comes with both tiles
        if (feature.id === undefined || byId.has(feature.id)) continue;
        if (feature.geometry.type !== "Point") continue;
        const lngLat = feature.geometry.coordinates as LngLat;
        byId.set(feature.id, createDot(feature.id, lngLat, feature));
      }
      dots = [...byId.values()];
      if (latest.current.tapPoint) {
        dots.push(createDot("tap", latest.current.tapPoint));
      }
      measure(dots.filter(({ key }) => !altitudes.has(key)));
    };

    const draw = () => {
      const { clientWidth, clientHeight } = map.getCanvas();
      const ratio = window.devicePixelRatio;
      const width = Math.round(clientWidth * ratio);
      const height = Math.round(clientHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = `${clientWidth}px`;
        canvas.style.height = `${clientHeight}px`;
      }
      drawn = [];
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, clientWidth, clientHeight);

      const hasSource = Boolean(map.getSource(LEERSTAND_CLUSTER_SOURCE));
      const radius = dotRadius(map.getZoom(), latest.current.markerSymbolSize);
      const lift = LIFT * Math.sin((map.getPitch() * Math.PI) / 180);
      for (const dot of dots) {
        if (dot.feature && !hasSource) continue;
        const foot = projectAtAltitude(map, dot.lngLat, altitudes.get(dot.key));
        if (!foot) continue;
        const r = dot.feature ? radius : TAP_RADIUS;
        const y = foot.y - lift * r;
        if (
          foot.x < -r ||
          foot.x > clientWidth + r ||
          foot.y < -r ||
          y > clientHeight + r
        )
          continue;
        drawn.push({ dot, x: foot.x, y, footY: foot.y, radius: r });
      }
      // near dots over far ones, the selected position over all
      drawn.sort(
        (a, b) =>
          Number(!a.dot.feature) - Number(!b.dot.feature) || a.footY - b.footY
      );
      for (const item of drawn) {
        paintDot(ctx, item, dotColors(map, item.dot.feature));
      }
    };

    const hitsAt = (point: maplibregl.Point) => {
      const feature = drawn
        .filter(
          ({ dot, x, y, radius }) =>
            dot.feature && Math.hypot(x - point.x, y - point.y) <= radius
        )
        .pop()?.dot.feature;
      if (!feature) return null;
      return [
        {
          type: "Feature",
          id: feature.id,
          geometry: feature.geometry,
          properties: { ...feature.properties },
          source: LEERSTAND_CLUSTER_SOURCE,
          layer: { id: "leerstand-dots", type: "circle" },
          state: {},
        } as unknown as maplibregl.MapGeoJSONFeature,
      ];
    };

    const onSourceData = (e: maplibregl.MapSourceDataEvent) => {
      if (e.sourceId === LEERSTAND_CLUSTER_SOURCE && e.isSourceLoaded) {
        collect();
      }
    };
    // no map repaint here, it would end in the next idle
    const onIdle = () => {
      collect();
      measure(dots);
      draw();
    };
    refresh.current = () => {
      collect();
      draw();
    };

    refresh.current();
    map.on("sourcedata", onSourceData);
    map.on("move", collect);
    map.on("render", draw);
    map.on("idle", onIdle);
    const removeHitProvider = registerClickHitProvider(map, hitsAt);

    return () => {
      refresh.current = undefined;
      map.off("sourcedata", onSourceData);
      map.off("move", collect);
      map.off("render", draw);
      map.off("idle", onIdle);
      removeHitProvider();
      lease.release();
      canvas.remove();
    };
  }, [map, is3d]);

  useEffect(() => {
    refresh.current?.();
  }, [markerSymbolSize, tapPoint]);
};
