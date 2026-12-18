import { t } from "../i18n";
import FlowMapDemo, { type FlowMapHints } from "./FlowMapDemo";

/**
 * The PALM-4U wind field of 21:00 as a volume, the geoportal's card
 * "Windfeld 3D bis 60 m" (`palm4uWindVolume(12, 60, 2.5)` in
 * `apps/geoportal/src/app/constants/fachzwillinge/workflows.ts`).
 *
 * The file covers 1.2 km by 1.2 km in 5 m cells and 12 levels of 5 m; it is
 * served from adhocdata with the CORS header the fetch needs. The view starts
 * tilted over the middle of the model.
 */

// middle of the model's four corners (sw 7.194403/51.265152,
// ne 7.211176/51.276201)
const CENTER: [number, number] = [7.2028, 51.2707];

// Zoom 15 is the gate, the particles run just above it. Under the tilt the
// whole box fits only below the gate; this view shows its far and east edges.
const VIEW = { center: CENTER, zoom: 15.05, pitch: 50, bearing: -20 };

const LAYER = {
  // the flat field of the same hour: what a map without WebGL2 draws instead
  service: "https://wupp-palm4u-rasterfari.cismet.de",
  scenario: "WIND/",
  layerPostfix: "_ts021",
  uvCorrection: { u: 1, v: 1 },
  // the model is 1200 m across: at 16 the view is already inside it
  minZoom: 15,
  altitudeM: 1.8,
  renderer: "webgl" as const,
  params: { color: "#FFFFFF" },
  volume: {
    url: "https://adhocdata.cismet.de/ES_B_FKP/wind_ts021_l12.bin",
    heightColors: ["#1E3A8A", "#FFE14D", "#FF9A1F", "#F0342B"],
    // dark blue for standing air, through turquoise and yellow to red from
    // 2.5 m/s on; 98 % of the air is slower
    colorBy: "speed" as const,
    speedColors: ["#1E3A8A", "#2BB3C0", "#FFE14D", "#F0342B"],
    maxSpeedMps: 2.5,
  },
};

const HINTS: FlowMapHints = {
  loading: t("Windfeld wird geladen …", "Loading the wind field …"),
  zoom: t(
    "Zum Ansehen des Windes näher heranzoomen.",
    "Zoom in closer to see the wind."
  ),
  error: t(
    "Das Windfeld ließ sich nicht laden.",
    "The wind field could not be loaded."
  ),
};

export default function FlowDemoVolume() {
  return <FlowMapDemo view={VIEW} layer={LAYER} hints={HINTS} />;
}
