import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import { createFlowLayer, type FlowLayerOptions } from "./cage";

/**
 * A MapLibre map with one caged flow layer on it: the part the flow demos
 * share. Each demo is a thin wrapper that says where the view starts and
 * which data the layer draws.
 */

const STADTPLAN_STYLE = "https://tiles.cismet.de/stadtplan/style.json";

export type FlowMapView = {
  center: [number, number];
  zoom: number;
  pitch?: number;
  bearing?: number;
};

/** what the layer draws; the map and the callbacks come from here */
export type FlowMapLayer = Omit<
  FlowLayerOptions,
  "map" | "onActiveChange" | "onLoadingChange" | "onError"
>;

type Hint = "loading" | "zoom" | "error" | null;

export type FlowMapHints = Record<Exclude<Hint, null>, string>;

type Props = {
  view: FlowMapView;
  layer: FlowMapLayer;
  hints: FlowMapHints;
  style?: string;
};

export default function FlowMapDemo({
  view,
  layer: layerOptions,
  hints,
  style = STADTPLAN_STYLE,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState<Hint>(createFlowLayer ? "loading" : null);

  // The demo is set up once: view, layer and style are constants of the
  // wrapper, so a new object per render must not rebuild the map.
  const initial = useRef({ view, layerOptions, style });

  useEffect(() => {
    const el = container.current;
    if (!el || !createFlowLayer) return;
    const { view, layerOptions, style } = initial.current;

    const map = new maplibregl.Map({
      container: el,
      style,
      center: view.center,
      zoom: view.zoom,
      pitch: view.pitch ?? 0,
      bearing: view.bearing ?? 0,
      minZoom: 12,
      maxZoom: 19,
      attributionControl: { compact: true },
      // the page scrolls past the demo; the map only zooms with a modifier
      cooperativeGestures: true,
    });
    map.addControl(
      new maplibregl.NavigationControl({
        showCompass: view.pitch !== undefined || view.bearing !== undefined,
        visualizePitch: true,
      })
    );

    let layer: { destroy: () => void } | undefined;
    let active = true;
    let loading = true;
    const update = () => setHint(!active ? "zoom" : loading ? "loading" : null);

    map.once("load", () => {
      layer = createFlowLayer?.({
        ...layerOptions,
        map,
        onActiveChange: (a) => {
          active = a;
          update();
        },
        onLoadingChange: (l) => {
          loading = l;
          update();
        },
        onError: () => setHint("error"),
      });
    });

    return () => {
      layer?.destroy();
      map.remove();
    };
  }, []);

  if (!createFlowLayer) {
    return (
      <div className="demo-slot">
        <span>
          Diese Demo braucht cage und ist in diesem Build nicht enthalten.
        </span>
      </div>
    );
  }

  return (
    <div className="demo-live">
      <div ref={container} className="demo-map" />
      {hint && <div className="demo-hint">{hints[hint]}</div>}
    </div>
  );
}
