import type { LibreLayer } from "@carma-mapping/engines/maplibre";

import {
  DEFAULT_MIN_ANIMATION_ZOOM_256,
  starkregenConstants,
} from "./constants";
import type { EnvirometricsConfig, EnvirometricsControlState } from "./types";

/** the model layers drew at 80 % in the old map */
const MODEL_LAYER_OPACITY = 0.8;

/** the old map's thresholds, in Leaflet zoom (256 px tiles) */
const MIN_DIRECTIONS_ZOOM_256 = 14;
const DEFAULT_DIRECTION_STYLE = "starkregen:direction";

export type ModelLayerView = {
  /** the map's zoom in Leaflet zoom (256 px tiles), rounded down */
  zoom256: number;
  /** whether the particle animation is on and can draw (cage linked in) */
  animationRunning: boolean;
};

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
 * old map stacked them: the depths or the velocities with their direction
 * arrows, then additional layers. The arrows show from zoom 14 on, and only
 * where the particle animation does not run (below its zoom, or switched off).
 *
 * The course in time is not drawn here but by the `TimeSlider` addon, see
 * `time-series.tsx`.
 */
export const getModelLayers = (
  config: EnvirometricsConfig,
  state: EnvirometricsControlState,
  view?: ModelLayerView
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
    const minAnimationZoom =
      config.minAnimationZoom ?? DEFAULT_MIN_ANIMATION_ZOOM_256;
    if (
      simulation.directionsLayer &&
      view &&
      view.zoom256 >= MIN_DIRECTIONS_ZOOM_256 &&
      (!view.animationRunning || view.zoom256 < minAnimationZoom)
    ) {
      layers.push(
        modelWms(
          config,
          simulation.directionsLayer,
          simulation.directionStyle ?? DEFAULT_DIRECTION_STYLE,
          "envirometrics-directions"
        )
      );
    }
  }
  for (const [index, layer] of (state.additionalLayers ?? []).entries()) {
    layers.push(
      modelWms(config, layer, "starkregen:gebaeude", `envirometrics-additional-${index}`)
    );
  }
  return layers;
};
