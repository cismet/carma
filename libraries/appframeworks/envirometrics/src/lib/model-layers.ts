import type { LibreLayer } from "@carma-mapping/engines/maplibre";

import { starkregenConstants } from "./constants";
import type { EnvirometricsConfig, EnvirometricsControlState } from "./types";

/** the model layers drew at 80 % in the old map */
const MODEL_LAYER_OPACITY = 0.8;

const modelWms = (
  config: EnvirometricsConfig,
  layers: string,
  styles: string | undefined,
  carmaLayerId: string
): LibreLayer => ({
  type: "wms",
  url: config.modelWMS,
  layers,
  ...(styles ? { styles } : {}),
  version: "1.1.1",
  format: "image/png",
  transparent: true,
  opacity: MODEL_LAYER_OPACITY,
  carmaLayerId,
});

/**
 * The model layers of the current state as MapLibre layers, in the order the
 * old map stacked them: the depths or the velocities, then additional layers.
 *
 * Not drawn yet: flow directions, the animation and time series.
 */
export const getModelLayers = (
  config: EnvirometricsConfig,
  state: EnvirometricsControlState
): LibreLayer[] => {
  const simulation = config.simulations[state.selectedSimulation];
  if (!simulation || state.valueMode !== starkregenConstants.SHOW_MAXVALUES) {
    return [];
  }
  const layers: LibreLayer[] = [];
  if (state.displayMode === starkregenConstants.SHOW_HEIGHTS) {
    const depthLayer = simulation.depthLayer ?? simulation.getLayer?.(state);
    if (depthLayer) {
      layers.push(
        modelWms(config, depthLayer, simulation.depthStyle, "envirometrics-depth")
      );
    }
  } else if (simulation.velocityLayer) {
    layers.push(
      modelWms(
        config,
        simulation.velocityLayer,
        simulation.velocityStyle,
        "envirometrics-velocity"
      )
    );
  }
  for (const [index, layer] of (state.additionalLayers ?? []).entries()) {
    layers.push(
      modelWms(config, layer, "starkregen:gebaeude", `envirometrics-additional-${index}`)
    );
  }
  return layers;
};
