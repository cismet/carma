import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import { t } from "../i18n";
import { createBlendLayer, type BlendLayerHandle } from "./cage";

/**
 * The PALM-4U PET series of the training run around the Rathaus, the
 * geoportal's "PET Tagesgang" card (`palm4uThermalSeries` in
 * `apps/geoportal/src/app/constants/fachzwillinge/workflows.ts`): one WMS
 * layer per full hour from 06:00 to 20:00, crossfaded by cage in 20 sub-steps
 * per hour.
 *
 * The slider is the demo's own, not carma's TimeSlider addon: that one needs
 * the addon registry and the map controls of an app. What is shown here is
 * the caged part, the blend between two delivered images.
 */

const STYLE = "https://tiles.cismet.de/stadtplan/style.json";
const WMS = "https://wupp-palm4u-wms.cismet.de/geoserver/wms?SERVICE=WMS";
const HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const LAYERS = HOURS.map(
  (hour) => `palm4u:L_PET_pet3857_ts${String(hour).padStart(3, "0")}`
);
const STEPS = 20;
const MAX_POSITION = (HOURS.length - 1) * STEPS;
/** one sub-step per tick: an hour in 1.2 s, the day in 17 s */
const TICK_MS = 60;

// The model's 1200 m square (sw 7.194403/51.265152, ne 7.211176/51.276201,
// middle 7.2028/51.2707). The view centres about 100 m south of the middle,
// so the square ends above the time bar.
const CENTER: [number, number] = [7.2028, 51.2698];
const ZOOM = 14.1;

/** the simulated time of day at a slider position, to the minute */
const timeAt = (position: number): string => {
  const minutes = Math.round((HOURS[0] + position / STEPS) * 60);
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
};

export default function WmsBlendDemo() {
  const container = useRef<HTMLDivElement>(null);
  const layer = useRef<BlendLayerHandle>();
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = container.current;
    if (!el || !createBlendLayer) return;

    const map = new maplibregl.Map({
      container: el,
      style: STYLE,
      center: CENTER,
      zoom: ZOOM,
      minZoom: 12,
      maxZoom: 19,
      attributionControl: { compact: true },
      // the page scrolls past the demo; the map only zooms with a modifier
      cooperativeGestures: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));

    // the whole series in view starts the day running, once
    let started = false;
    map.once("load", () => {
      layer.current = createBlendLayer?.({
        map,
        wmsUrl: WMS,
        layers: LAYERS,
        styles: "palm4u:pet",
        intermediateValuesCount: STEPS,
        opacity: 0.85,
        onFrameLoaded: (count, total) => {
          setLoaded(count);
          if (count === total && !started) {
            started = true;
            setPlaying(true);
          }
        },
        onFramesReset: () => setLoaded(0),
        onError: () => setFailed(true),
      });
    });

    return () => {
      layer.current?.destroy();
      layer.current = undefined;
      map.remove();
    };
  }, []);

  useEffect(() => {
    layer.current?.setPosition(position);
  }, [position]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setPosition((p) => (p >= MAX_POSITION ? 0 : p + 1));
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [playing]);

  if (!createBlendLayer) {
    return (
      <div className="demo-slot">
        <span>
          {t(
            "Diese Demo braucht cage und ist in diesem Build nicht enthalten.",
            "This demo needs cage and is not part of this build."
          )}
        </span>
      </div>
    );
  }

  const hint = failed
    ? t(
        "Einzelne Zeitschritte ließen sich nicht laden.",
        "Some time steps could not be loaded."
      )
    : loaded < HOURS.length
    ? t(
        `Zeitschritte werden geladen: ${String(loaded)} von ${String(
          HOURS.length
        )}`,
        `Loading time steps: ${String(loaded)} of ${String(HOURS.length)}`
      )
    : null;

  return (
    <div className="demo-live">
      <div ref={container} className="demo-map" />
      <div className="demo-timebar">
        <button
          type="button"
          className="demo-play"
          aria-label={playing ? t("Anhalten", "Pause") : t("Abspielen", "Play")}
          onClick={() => setPlaying((p) => !p)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {playing ? (
              <path d="M8 5v14M16 5v14" />
            ) : (
              <path d="M8 5l11 7-11 7z" />
            )}
          </svg>
        </button>
        <input
          type="range"
          min={0}
          max={MAX_POSITION}
          step={1}
          value={position}
          aria-label={t("Uhrzeit", "Time of day")}
          aria-valuetext={timeAt(position)}
          onChange={(e) => {
            setPlaying(false);
            setPosition(Number(e.target.value));
          }}
        />
        <span className="demo-time">
          {timeAt(position)}
          {t(" Uhr", "")}
        </span>
      </div>
      {hint && <div className="demo-hint demo-hint-high">{hint}</div>}
    </div>
  );
}
