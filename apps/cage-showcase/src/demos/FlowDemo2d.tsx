import FlowMapDemo, { type FlowMapHints } from "./FlowMapDemo";

/**
 * Starkregen T50 flow particles over the Stadtplan, the same scenario the
 * geoportal's "Starkregen T50 Fließwege" card launches
 * (`apps/geoportal/src/app/constants/fachzwillinge/workflows.ts`).
 *
 * The view starts at Mühlenweg / Große Flurstraße; the u/v data comes per
 * view from the rasterfari service as in the geoportal.
 */

// Mühlenweg / Große Flurstraße, as in rainhazardmap-wuppertal
// ?lat=51.27390058385119&lng=7.20206379890442&zoom=18
const CENTER: [number, number] = [7.20206379890442, 51.27390058385119];

const VIEW = {
  center: CENTER,
  // Leaflet zoom 18 (256 px tiles) is MapLibre zoom 17 (512 px tiles)
  zoom: 17,
};

const LAYER = {
  service: "https://rain-rasterfari-wuppertal.cismet.de",
  scenario: "T50/",
  // MapLibre zoom from which the animation runs, as in the geoportal card
  minZoom: 16,
};

const HINTS: FlowMapHints = {
  loading: "Strömungsdaten werden geladen …",
  zoom: "Zum Ansehen der Fließwege näher heranzoomen.",
  error: "Die Strömungsdaten ließen sich nicht laden.",
};

export default function FlowDemo2d() {
  return <FlowMapDemo view={VIEW} layer={LAYER} hints={HINTS} />;
}
