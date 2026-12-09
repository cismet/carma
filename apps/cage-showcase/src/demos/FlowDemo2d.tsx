import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import { createFlowLayer } from "./cage";

/**
 * Starkregen T50 flow particles over the Stadtplan, the same scenario the
 * geoportal's "Starkregen T50 Fließwege" card launches
 * (`apps/geoportal/src/app/constants/fachzwillinge/workflows.ts`).
 *
 * The view starts inside the preloaded u/v box (Elberfeld, the projection
 * model's area), so the first frame needs no rasterfari request; panning out
 * of it fetches per view from the service as in the geoportal.
 */

const STYLE = "https://tiles.cismet.de/stadtplan/style.json";
const SERVICE = "https://rain-rasterfari-wuppertal.cismet.de";
const PRELOAD = {
  u: "https://assets.cismet.de/cache/t50_u.tif",
  v: "https://assets.cismet.de/cache/t50_v.tif",
};
// centre of the preload raster (gdalinfo of t50_u.tif)
const CENTER: [number, number] = [7.112, 51.2454];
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
      zoom: 16.6,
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
    const update = () =>
      setHint(!active ? "zoom" : loading ? "loading" : null);

    map.once("load", () => {
      layer = createFlowLayer?.({
        map,
        service: SERVICE,
        scenario: "T50/",
        minZoom: MIN_ZOOM,
        preload: PRELOAD,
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
        <span>Diese Demo braucht cage und ist in diesem Build nicht enthalten.</span>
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
