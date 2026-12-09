import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import { createFlowLayer } from "./cage";

/**
 * Starkregen T50 flow particles over the Stadtplan, the same scenario the
 * geoportal's "Starkregen T50 Fließwege" card launches
 * (`apps/geoportal/src/app/constants/fachzwillinge/workflows.ts`).
 *
 * The view starts at Mühlenweg / Große Flurstraße; the u/v data comes per
 * view from the rasterfari service as in the geoportal.
 */

const STYLE = "https://tiles.cismet.de/stadtplan/style.json";
const SERVICE = "https://rain-rasterfari-wuppertal.cismet.de";
// Mühlenweg / Große Flurstraße, as in rainhazardmap-wuppertal
// ?lat=51.27390058385119&lng=7.20206379890442&zoom=18
const CENTER: [number, number] = [7.20206379890442, 51.27390058385119];
// Leaflet zoom 18 (256 px tiles) is MapLibre zoom 17 (512 px tiles)
const START_ZOOM = 17;
// MapLibre zoom from which the animation runs, as in the geoportal card
const MIN_ZOOM = 16;

type Hint = "loading" | "zoom" | "error" | null;

const hintText: Record<Exclude<Hint, null>, string> = {
  loading: "Strömungsdaten werden geladen …",
  zoom: "Zum Ansehen der Fließwege näher heranzoomen.",
  error: "Die Strömungsdaten ließen sich nicht laden.",
};

export default function FlowDemo2d() {
  const container = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState<Hint>(createFlowLayer ? "loading" : null);

  useEffect(() => {
    const el = container.current;
    if (!el || !createFlowLayer) return;

    const map = new maplibregl.Map({
      container: el,
      style: STYLE,
      center: CENTER,
      zoom: START_ZOOM,
      minZoom: 12,
      maxZoom: 19,
      attributionControl: { compact: true },
      // the page scrolls past the demo; the map only zooms with a modifier
      cooperativeGestures: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));

    let layer: { destroy: () => void } | undefined;
    let active = true;
    let loading = true;
    const update = () => setHint(!active ? "zoom" : loading ? "loading" : null);

    map.once("load", () => {
      layer = createFlowLayer?.({
        map,
        service: SERVICE,
        scenario: "T50/",
        minZoom: MIN_ZOOM,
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
      {hint && <div className="demo-hint">{hintText[hint]}</div>}
    </div>
  );
}
