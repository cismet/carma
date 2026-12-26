import { useContext, useEffect, useRef } from "react";
import type maplibregl from "maplibre-gl";

import {
  mountStaffGauge,
  NRW_DGM1_TERRAIN,
  sampleTerrainHeight,
  type StaffGaugeHandle,
} from "@carma-mapping/addons";

import { starkregenConstants } from "./constants";
import { useEnvirometrics3d } from "./envirometrics-3d";
import { EnviroMetricMapContext } from "./EnviroMetricMapContextProvider";
import { webMercatorToLngLat } from "./feature-info";
import type { EnvirometricsControlState } from "./types";

/** the gauge's height without water, as in the Cesium version */
const GAUGE_MIN_HEIGHT_M = 2;
/** how far the gauge reaches above the water */
const GAUGE_FREEBOARD_M = 0.5;

/**
 * The gauge reaches half a metre above the water, at least 2 m. Only a
 * maximum depth sets it: a velocity is no height, and a time series has no
 * single value. -10 (request running) and -1 (no water) give the minimum.
 */
const gaugeHeight = (state: EnvirometricsControlState) => {
  const value = state.currentFeatureInfoValue;
  const isDepth =
    state.currentFeatureInfoSelectedDisplayMode === starkregenConstants.SHOW_HEIGHTS;
  return isDepth && typeof value === "number" && value > 0
    ? Math.max(GAUGE_MIN_HEIGHT_M, Math.ceil(value + GAUGE_FREEBOARD_M))
    : GAUGE_MIN_HEIGHT_M;
};

/**
 * Feature info in the 3D view: a staff gauge stands on the ground at the
 * queried spot while query mode is on. The click itself is the map's, the
 * same in 2D and 3D. Pass the map only while it shows 3D; with `null` the
 * gauge goes. Must run inside `EnvirometricsMap` (it reads its context).
 */
export const useFeatureInfoGauge3d = (map: maplibregl.Map | null) => {
  const { controlState } = useContext(EnviroMetricMapContext);
  const modeActive = Boolean(controlState.featureInfoModeActivated);
  const position = controlState.currentFeatureInfoPosition;
  const height = gaugeHeight(controlState);

  // one gauge per map; it moves with the query and goes with the mode
  const gaugeRef = useRef<StaffGaugeHandle | null>(null);
  useEffect(() => {
    if (!map) return;
    return () => {
      gaugeRef.current?.dispose();
      gaugeRef.current = null;
    };
  }, [map]);

  const x = position?.[0];
  const y = position?.[1];
  useEffect(() => {
    if (!map) return;
    if (!modeActive || x === undefined || y === undefined) {
      gaugeRef.current?.setVisible(false);
      return;
    }
    let cancelled = false;
    const lngLat = webMercatorToLngLat(x, y);
    void sampleTerrainHeight(NRW_DGM1_TERRAIN, lngLat).then((ground) => {
      if (cancelled || ground === null) return;
      const placement = { lngLat, groundHeight: ground, height };
      if (gaugeRef.current) {
        gaugeRef.current.setPlacement(placement);
        gaugeRef.current.setVisible(true);
      } else {
        gaugeRef.current = mountStaffGauge(map, placement);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [map, modeActive, x, y, height]);
};

/**
 * `useFeatureInfoGauge3d` as a child of `EnvirometricsMap`, for apps that
 * need nothing else from its context.
 */
export const FeatureInfoGauge3d = () => {
  const view3d = useEnvirometrics3d();
  useFeatureInfoGauge3d(view3d?.is3d ? view3d.map : null);
  return null;
};
