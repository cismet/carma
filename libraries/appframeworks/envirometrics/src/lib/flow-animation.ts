import { useEffect } from "react";
import type maplibregl from "maplibre-gl";

import { attachToSharedScene, useCreateFlowLayer } from "@carma-mapping/addons";

import {
  DEFAULT_MIN_ANIMATION_ZOOM_256,
  starkregenConstants,
} from "./constants";
import type { EnvirometricsConfig, EnvirometricsControlState } from "./types";

/**
 * Particle density and speed matched to the live Leaflet rain hazard map
 * (Wuppertal, zoom 18, both canvases at 1x): cage's defaults (pathFactor 8,
 * speed 36) drew about a fifth fewer streaks with tails about a quarter
 * longer.
 *
 * Look matched again for the webgl renderer (aerial, SRI 10, Leaflet zoom 18,
 * devicePixelRatio 2): the old app strokes `#326C88` at width 1 onto a 1x
 * canvas that the browser scales up, which leaves soft, light streaks; the
 * webgl strokes are sharp at device resolution and fade smoothly down to
 * almost nothing, so with cage's values they came out darker and longer.
 * Hence a translucent colour, width 1.5 and every row's fade raised to the
 * power 1.2 (lifetimes unchanged). Slow flow still shows dots where the old
 * app shows short dashes: there the 1x canvas turns a sub-pixel move into a
 * whole canvas pixel, which the upscaling doubles.
 */
const FLOW_PARAMS = {
  pathFactor: 12,
  speed: 26,
  color: "rgba(50, 108, 136, 0.55)",
  width: 1.5,
  profile: [
    { zoom: 16, fade: 0.765, maxAge: 50 },
    { zoom: 17, fade: 0.8, maxAge: 80 },
    { zoom: 18, fade: 0.834, maxAge: 110 },
    { zoom: 19, fade: 0.87, maxAge: 140 },
    { zoom: 20, fade: 0.905, maxAge: 170 },
    { zoom: 21, fade: 0.94, maxAge: 200 },
  ],
};

/**
 * Height of the particles above the terrain in 3D, metres: at 0 the mesh's
 * ground hides them in places, the terrain model lies a little below it.
 */
const PARTICLE_ALTITUDE_M = 1;

/**
 * Whether the flow animation is meant to run in this state: max values shown
 * and the animation switched on, the old map's condition. The zoom gate
 * (`minAnimationZoom`) is the particle layer's own.
 */
export const isFlowAnimationWanted = (state: EnvirometricsControlState) =>
  state.valueMode === starkregenConstants.SHOW_MAXVALUES &&
  Boolean(state.animationEnabled);

/**
 * The particle animation of the flow over the scenario's u/v rasters, from
 * the rasterfari of `config.rasterfariURL` under the scenario's `animation`
 * folder. Drawn by cage's flow-field layer; without cage nothing is drawn,
 * and the direction arrows stand in for it (see `getModelLayers`).
 *
 * Drawn in the map's own frame (cage's webgl renderer), so it works in 3D
 * as well: on the terrain, hidden by buildings and the mesh in front of it.
 * `paused` takes it off, e.g. in a 3D view that shows the model otherwise.
 */
export const useFlowAnimation = (
  map: maplibregl.Map | null,
  config: EnvirometricsConfig,
  state: EnvirometricsControlState,
  paused: boolean
) => {
  const createFlowLayer = useCreateFlowLayer();
  const simulation = config.simulations[state.selectedSimulation];
  const scenario = simulation?.animation ?? simulation?.animationPrefix;
  const layerPostfix = simulation?.animationPostfix;
  const service = config.rasterfariURL;
  const minZoom =
    (config.minAnimationZoom ?? DEFAULT_MIN_ANIMATION_ZOOM_256) - 1;
  const wanted = isFlowAnimationWanted(state) && !paused;

  useEffect(() => {
    if (!map || !createFlowLayer || !wanted || !service || !scenario) {
      return undefined;
    }
    const handle = createFlowLayer({
      map,
      service,
      scenario,
      ...(layerPostfix ? { layerPostfix } : {}),
      minZoom,
      params: FLOW_PARAMS,
      // drawn in the map's own frame: the canvas overlay runs a loop of its
      // own and trails the map by a frame on fast pans
      renderer: "webgl",
      // drawn from inside the shared three.js scene's frame: that scene
      // clears its depth when it is done, so a layer of its own would be
      // hidden by nothing (LoD2) or painted over (the mesh)
      attach: attachToSharedScene(map),
      altitudeM: PARTICLE_ALTITUDE_M,
      // a fast pan runs past the fetched field before the next one arrives;
      // half a viewport of reserve on every side instead of cage's 15 %
      viewportBuffer: 2,
      onError: (error) => {
        console.error("[ENVIROMETRICS FLOW] velocity field request failed", error);
      },
    });
    return () => handle.destroy();
  }, [map, createFlowLayer, wanted, service, scenario, layerPostfix, minZoom]);

  return { available: Boolean(createFlowLayer && service && scenario) };
};
