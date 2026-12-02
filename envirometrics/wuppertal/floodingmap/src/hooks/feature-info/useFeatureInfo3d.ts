import { useContext, useEffect, useRef } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { EnviroMetricMapContext } from "@carma-appframeworks/envirometrics";

import {
  mountStaffGauge,
  NRW_DGM1_TERRAIN,
  sampleTerrainHeight,
  type StaffGaugeHandle,
} from "@carma-mapping/addons";

import { getWebMercatorInWGS84 } from "../../utils/geo";

/** the gauge's height without water, as in the Cesium version */
const GAUGE_MIN_HEIGHT_M = 2;
/** how far the gauge reaches above the water */
const GAUGE_FREEBOARD_M = 0.5;

/**
 * The gauge reaches half a metre above the water, at least 2 m. The library
 * reports -10 while a request runs and -1 where the model has no water.
 */
const gaugeHeight = (value: unknown) =>
  typeof value === "number" && value > 0
    ? Math.max(GAUGE_MIN_HEIGHT_M, Math.ceil(value + GAUGE_FREEBOARD_M))
    : GAUGE_MIN_HEIGHT_M;

/**
 * Feature info in the 3D view: a staff gauge stands on the ground at the
 * queried spot. The click itself is the map's, the same in 2D and 3D.
 */
export const useFeatureInfo3d = (map: MaplibreMap | null) => {
  const { controlState } = useContext(EnviroMetricMapContext);
  const modeActive = Boolean(controlState.featureInfoModeActivated);
  const position = controlState.currentFeatureInfoPosition as
    | [number, number]
    | undefined;
  const height = gaugeHeight(controlState.currentFeatureInfoValue);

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
    const { lat, lon } = getWebMercatorInWGS84([x, y]);
    const lngLat: [number, number] = [lon, lat];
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
