import { useCallback, useEffect, useRef, useState } from "react";
import type maplibregl from "maplibre-gl";

import {
  useCreateRunoffWater,
  type RunoffWaterEngine,
  type RunoffWaterHandle,
  type RunoffWaterParams,
} from "@carma-mapping/addons";
import {
  acquireSharedThreeScene,
  getMapPlaneHeight,
  hasStandaloneTerrain,
} from "@carma-mapping/engines/maplibre";

import { DEFAULT_MIN_ANIMATION_ZOOM_256 } from "../constants";
import { webMercatorToLngLat } from "../feature-info";
import type { EnvirometricsConfig, EnvirometricsControlState } from "../types";

/** what the caged water draws through */
const ENGINE: RunoffWaterEngine = {
  acquireSharedThreeScene,
  getMapPlaneHeight,
  hasStandaloneTerrain,
};

/**
 * Where the 3D runoff water replaces the particle animation. Which 3D views
 * qualify is the app's call (in Wuppertal: the mesh, i.e. the aerial
 * background); the rest of the condition is the particles' own: max values
 * shown and the animation switched on.
 */
export type RunoffWater3dOptions = {
  /** whether the 3D view of this state shows the water instead of particles */
  when: (state: EnvirometricsControlState) => boolean;
  /** shows the panel with the look's knobs (the app's `ff=debug`) */
  debug?: boolean;
};

export type RunoffWaterControl = {
  /**
   * Whether this build has the water at all. It is caged; without cage the
   * map keeps the particle animation in 3D as well.
   */
  available: boolean;
  /** whether the water is mounted right now */
  running: boolean;
  /** changes one knob; kept for the next time the water is built */
  setParam: (key: string, value: number | string | boolean) => void;
  /** the knobs set so far; the rest stand at their defaults */
  getParams: () => Partial<RunoffWaterParams>;
};

/**
 * Mounts the runoff water on the map while `active`, for the selected
 * simulation's rasters on the config's rasterfari.
 */
export const useRunoffWater = (
  map: maplibregl.Map | null,
  config: EnvirometricsConfig,
  state: EnvirometricsControlState,
  active: boolean
): RunoffWaterControl => {
  const createRunoffWater = useCreateRunoffWater();
  const simulation = config.simulations[state.selectedSimulation];
  const scenario = simulation?.animation ?? simulation?.animationPrefix;
  const service = config.rasterfariURL;
  // the particles' zoom gate, in MapLibre zoom
  const minZoom = (config.minAnimationZoom ?? DEFAULT_MIN_ANIMATION_ZOOM_256) - 1;

  // the knobs as last set, so a rebuilt water starts with them
  const params = useRef<Partial<RunoffWaterParams>>({});
  const handleRef = useRef<RunoffWaterHandle | null>(null);
  const [running, setRunning] = useState(false);

  const setParam = useCallback<RunoffWaterControl["setParam"]>((key, value) => {
    params.current = { ...params.current, [key]: value };
    handleRef.current?.setParam(key, value);
  }, []);

  useEffect(() => {
    if (!map || !active || !service || !scenario || !createRunoffWater) {
      return undefined;
    }
    const handle = createRunoffWater({
      map,
      engine: ENGINE,
      service,
      scenario,
      minZoom,
      params: params.current,
      onError: (error) => {
        console.error("[RUNOFF WATER] field request failed", error);
      },
    });
    handleRef.current = handle;
    handle.setPole(poleRef.current);
    setRunning(true);
    return () => {
      handleRef.current = null;
      setRunning(false);
      handle.destroy();
    };
  }, [map, active, service, scenario, minZoom, createRunoffWater]);

  // the query's staff gauge, while query mode is on: rings and a wake
  const position = state.featureInfoModeActivated
    ? state.currentFeatureInfoPosition
    : undefined;
  const poleX = position?.[0];
  const poleY = position?.[1];
  const poleRef = useRef<[number, number] | null>(null);
  useEffect(() => {
    poleRef.current =
      poleX !== undefined && poleY !== undefined ? webMercatorToLngLat(poleX, poleY) : null;
    handleRef.current?.setPole(poleRef.current);
  }, [poleX, poleY, running]);

  const getParams = useCallback(() => params.current, []);

  return { available: Boolean(createRunoffWater), running, setParam, getParams };
};
