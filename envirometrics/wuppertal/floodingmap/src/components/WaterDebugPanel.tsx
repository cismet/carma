import { useEffect, useState, type CSSProperties } from "react";

import {
  WATER_LOOK_DEFAULT,
  WATER_SKIES,
  type FloodLayerHandle,
  type WaterLook,
  type WaterSky,
} from "@carma-mapping/addons";

/**
 * Debug panel (`ff=debug`): every value of the rippling water's look, live
 * on the map. "Werte kopieren" puts the current set on the clipboard, so a
 * good one can become the default.
 */

type NumberKey = {
  [K in keyof WaterLook]: WaterLook[K] extends number ? K : never;
}[keyof WaterLook];

const SLIDERS: {
  key: NumberKey;
  label: string;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: "luminosity", label: "Helligkeit", min: 0, max: 1, step: 0.01 },
  { key: "roughness", label: "Rauheit", min: 0, max: 0.6, step: 0.01 },
  { key: "opacity", label: "Deckkraft", min: 0, max: 1, step: 0.01 },
  { key: "mirror", label: "Spiegelung", min: 0, max: 1, step: 0.01 },
  { key: "clouds", label: "Wolken", min: 0, max: 1, step: 0.01 },
  { key: "sunAzimuth", label: "Sonne Azimut", min: 0, max: 360, step: 1 },
  { key: "sunElevation", label: "Sonne Höhe", min: 5, max: 90, step: 1 },
  { key: "rippleGain", label: "Wellen Stärke", min: 0, max: 20, step: 0.5 },
  { key: "viscosity", label: "Zähigkeit", min: 0, max: 1, step: 0.01 },
  { key: "unrest", label: "Unruhe (Tropfen/s)", min: 0, max: 200, step: 1 },
  { key: "unrestStrength", label: "Unruhe Höhe (m)", min: 0, max: 0.06, step: 0.001 },
  { key: "ringEvery", label: "Ringe alle (s), 0 = aus", min: 0, max: 6, step: 0.25 },
  { key: "rain", label: "Regen (Tropfen/s)", min: 0, max: 2000, step: 10 },
];

const panel: CSSProperties = {
  position: "fixed",
  top: 56,
  right: 12,
  zIndex: 1000,
  width: 260,
  maxHeight: "calc(100vh - 80px)",
  overflowY: "auto",
  padding: "8px 12px 12px",
  background: "rgba(255, 255, 255, 0.94)",
  borderRadius: 6,
  boxShadow: "0 2px 10px rgba(0, 0, 0, 0.25)",
  font: "12px/1.3 sans-serif",
  color: "#222",
};
const row: CSSProperties = { display: "block", marginTop: 8 };
const head: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontWeight: 600,
};
const button: CSSProperties = {
  font: "inherit",
  padding: "2px 8px",
  cursor: "pointer",
};

const format = (value: number, step: number) =>
  step >= 1 ? String(value) : value.toFixed(step >= 0.01 ? 2 : 3);

export const WaterDebugPanel = ({ water }: { water: FloodLayerHandle }) => {
  const [look, setLook] = useState<WaterLook>(WATER_LOOK_DEFAULT);
  const [open, setOpen] = useState(true);

  // a new scenario builds a new layer: it gets the panel's look too
  useEffect(() => {
    water.setWaterLook(look);
  }, [water, look]);

  const set = <K extends keyof WaterLook>(key: K, value: WaterLook[K]) =>
    setLook((current) => ({ ...current, [key]: value }));

  const copy = () => {
    const text = JSON.stringify(look, null, 2);
    console.log("[WATER DEBUG]", text);
    void navigator.clipboard?.writeText(text);
  };

  return (
    <div style={panel}>
      <div style={head}>
        <span>Wasser</span>
        <button style={button} onClick={() => setOpen((o) => !o)}>
          {open ? "–" : "+"}
        </button>
      </div>
      {open && (
        <>
          <label style={row}>
            Farbe{" "}
            <input
              type="color"
              value={look.color}
              onChange={(e) => set("color", e.target.value)}
            />
          </label>
          <label style={row}>
            Himmel{" "}
            <select
              value={look.sky}
              onChange={(e) => set("sky", e.target.value as WaterSky)}
            >
              {(Object.keys(WATER_SKIES) as WaterSky[]).map((key) => (
                <option key={key} value={key}>
                  {WATER_SKIES[key].label}
                </option>
              ))}
            </select>
          </label>
          {SLIDERS.map(({ key, label, min, max, step }) => (
            <label key={key} style={row}>
              {label}: {format(look[key], step)}
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={look[key]}
                onChange={(e) => set(key, Number(e.target.value))}
                style={{ width: "100%" }}
              />
            </label>
          ))}
          <div style={{ ...row, display: "flex", gap: 8 }}>
            <button style={button} onClick={() => setLook(WATER_LOOK_DEFAULT)}>
              Standard
            </button>
            <button style={button} onClick={copy}>
              Werte kopieren
            </button>
          </div>
        </>
      )}
    </div>
  );
};
