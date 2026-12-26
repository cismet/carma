import { FEATURE_INFO_VALUE_LOADING, starkregenConstants } from "./constants";
import type {
  EnvirometricsConfig,
  EnvirometricsControlState,
  EnvirometricsSetters,
} from "./types";

const EARTH_RADIUS = 6378137;

/** WGS84 to EPSG:3857 metres */
export const lngLatToWebMercator = (lng: number, lat: number): [number, number] => [
  (EARTH_RADIUS * lng * Math.PI) / 180,
  EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];

/** EPSG:3857 metres to WGS84 */
export const webMercatorToLngLat = (x: number, y: number): [number, number] => [
  ((x / EARTH_RADIUS) * 180) / Math.PI,
  ((2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * 180) / Math.PI,
];

export const getRoundedDepthValueStringForValue = (featureValue: number) => {
  if (featureValue > 1.5) return `> 150 cm`;
  if (featureValue < 0.1) return `< 10 cm`;
  return `ca. ${Math.round(featureValue * 10.0) * 10.0} cm`;
};

export const getRoundedVelocityValueStringForValue = (featureValue: number) => {
  if (featureValue > 6) return `> 6 m/s`;
  if (featureValue < 0.2) return `< 0,2 m/s`;
  return `ca. ${(Math.round(featureValue * 10) / 10).toString().replace(".", ",")} m/s`;
};

/** half the side of the box the model is asked about, in metres */
const MINIMAL_BOX_SIZE = 0.0001;

const getQueryLayers = (
  state: EnvirometricsControlState,
  config: EnvirometricsConfig
): string | undefined => {
  const simulation = config.simulations[state.selectedSimulation];
  if (!simulation) return undefined;
  const heights = state.displayMode === starkregenConstants.SHOW_HEIGHTS;
  if (state.valueMode === starkregenConstants.SHOW_MAXVALUES) {
    if (simulation.getFeatureInfoLayer) return simulation.getFeatureInfoLayer(state);
    return heights ? simulation.depthLayer : simulation.velocityLayer;
  }
  const timeLayers = heights
    ? simulation.depthTimeDimensionLayers
    : simulation.velocityTimeDimensionLayers;
  return timeLayers?.join(",");
};

/**
 * Asks the model for the value at a point: a 1x1 pixel GetFeatureInfo on the
 * model WMS, the same request the old map made. With max values it keeps the
 * highest value over all features (layers queried together, e.g. with and
 * without flood protection), with time series one value per time layer.
 *
 * Without a position it repeats the last query, when the scenario or mode
 * changed since or `forced` is set.
 */
export const getFeatureInfoRequest = (
  latlng: { lat: number; lng: number } | undefined,
  state: EnvirometricsControlState,
  setX: EnvirometricsSetters,
  config: EnvirometricsConfig,
  forced = false
) => {
  let pos: [number, number];
  if (!latlng) {
    if (
      state.currentFeatureInfoPosition &&
      (forced ||
        state.currentFeatureInfoSelectedSimulation !== state.selectedSimulation ||
        state.currentFeatureInfoSelectedDisplayMode !== state.displayMode ||
        state.currentFeatureInfoSelectedValueMode !== state.valueMode)
    ) {
      pos = state.currentFeatureInfoPosition;
    } else {
      return;
    }
  } else {
    pos = lngLatToWebMercator(latlng.lng, latlng.lat);
  }

  const layersString = getQueryLayers(state, config);
  if (!layersString) return;
  const maxValues = state.valueMode === starkregenConstants.SHOW_MAXVALUES;
  setX.setCurrentFeatureInfoValue(maxValues ? FEATURE_INFO_VALUE_LOADING : []);
  const valueAttributeName =
    state.displayMode === starkregenConstants.SHOW_HEIGHTS ? "depth" : "velocity";

  const url =
    config.modelWMS +
    `&request=GetFeatureInfo&format=image%2Fpng&transparent=true&` +
    `version=1.1.1&tiled=true&width=1&height=1&srs=EPSG%3A3857&` +
    `bbox=${pos[0] - MINIMAL_BOX_SIZE},${pos[1] - MINIMAL_BOX_SIZE},` +
    `${pos[0] + MINIMAL_BOX_SIZE},${pos[1] + MINIMAL_BOX_SIZE}&` +
    `x=0&y=0&layers=${layersString}&feature_count=100&` +
    `QUERY_LAYERS=${layersString}&INFO_FORMAT=application/json`;

  const finish = (value: EnvirometricsControlState["currentFeatureInfoValue"]) => {
    setX.setCurrentFeatureInfoSelectedSimulation(state.selectedSimulation);
    setX.setCurrentFeatureInfoValue(value);
    setX.setCurrentFeatureInfoPosition(pos);
    setX.setCurrentFeatureInfoSelectedDisplayMode(state.displayMode);
    setX.setCurrentFeatureInfoSelectedValueMode(state.valueMode);
  };

  fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`GetFeatureInfo answered ${response.status}`);
      return response.json();
    })
    .then((data: { features: { properties: Record<string, number> }[] }) => {
      if (maxValues) {
        let value = -1;
        for (const feature of data.features) {
          const featureValue = feature.properties[valueAttributeName];
          if (featureValue > value) value = featureValue;
        }
        finish(value);
        return;
      }
      const values = data.features.map((f) => f.properties[valueAttributeName]);
      const times = config.simulations[state.selectedSimulation]?.timeDimensionLayerX ?? [];
      finish(
        times.map((time, i) => ({
          time,
          value: values[i] !== -1 ? values[i] : undefined,
        }))
      );
    })
    .catch((error) => {
      console.warn("[ENVIROMETRICS] feature info request failed", error);
      finish(undefined);
    });
};
