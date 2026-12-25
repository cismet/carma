import { useEffect, useRef, useState } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  WUPPERTAL_TERRAIN_SOURCE_ID,
  getCameraRestriction,
  type CameraRestriction,
} from "@carma-mapping/engines/maplibre";

import type { ObliqueDataset } from "../types";
import {
  enterObliqueView,
  ensureTerrain,
  freePitch,
  leaveObliqueView,
  releaseCamera,
  type CameraFlight,
  type CameraView,
} from "../utils/obliqueCamera";

/**
 * The map's camera while the viewer is on: brought to browsing height on
 * switch-on, free to tilt and turn in between, on switch-off left where it
 * is (on a restricted map back to flat) with the field of view from before,
 * and handed back to whoever restricted it.
 *
 * Terrain is switched on for the duration when the style has the source,
 * since the camera altitudes of the images are absolute and a flat map
 * would put every image a hillside too low. On the way out it goes off
 * again only when the map is restricted afterwards; a free camera wants
 * relief anyway.
 */

export type CameraPhase = "idle" | "entering" | "active" | "leaving";

type Session = {
  before: Pick<CameraView, "pitch" | "bearing" | "fovDeg">;
  /** the map's restriction before the viewer freed it */
  restrictionBefore: CameraRestriction | null;
  terrainByUs: boolean;
  flight: CameraFlight | null;
};

type UseObliqueCameraModeOptions = {
  map: MaplibreMap | null;
  enabled: boolean;
  dataset: ObliqueDataset;
  terrainSourceId?: string;
  /**
   * While active, the wheel zooms the map the normal way. Off while the
   * preview is open: then the wheel changes the field of view instead, so
   * the preview stays aligned with the map.
   */
  wheelZoomsMap?: boolean;
};

export const useObliqueCameraMode = ({
  map,
  enabled,
  dataset,
  terrainSourceId = WUPPERTAL_TERRAIN_SOURCE_ID,
  wheelZoomsMap = false,
}: UseObliqueCameraModeOptions) => {
  const [phase, setPhase] = useState<CameraPhase>("idle");
  const sessionRef = useRef<Session | null>(null);
  // read at the start and the end of a session only: switching to another
  // flight while on keeps the session, the climb and the view to go back to
  const datasetRef = useRef(dataset);
  datasetRef.current = dataset;

  // the session holds the wheel zoom off; browsing without a preview lends
  // it back, and leaving the session takes it back before the tilt-out
  useEffect(() => {
    if (!map || phase !== "active" || !wheelZoomsMap) return undefined;
    map.scrollZoom.enable();
    return () => {
      if (sessionRef.current) map.scrollZoom.disable();
    };
  }, [map, phase, wheelZoomsMap]);

  useEffect(() => {
    if (!map) return undefined;

    if (enabled) {
      const session: Session = {
        before: {
          pitch: map.getPitch(),
          bearing: map.getBearing(),
          fovDeg: map.getVerticalFieldOfView(),
        },
        restrictionBefore: getCameraRestriction(map),
        terrainByUs: ensureTerrain(map, terrainSourceId),
        flight: null,
      };
      sessionRef.current = session;
      // while restricted the map holds maxPitch 0 and north-up; the override
      // lets the user tilt and turn, and the flights take an image's tilt
      freePitch(map);
      map.scrollZoom.disable();
      setPhase("entering");

      let cancelled = false;
      const flight = enterObliqueView(map, datasetRef.current);
      session.flight = flight;
      flight.done.then(() => {
        session.flight = null;
        if (!cancelled) setPhase("active");
      });

      return () => {
        cancelled = true;
        flight.cancel();
      };
    }

    const session = sessionRef.current;
    if (!session) return undefined;
    sessionRef.current = null;
    setPhase("leaving");

    let cancelled = false;
    const flight = leaveObliqueView(
      map,
      datasetRef.current,
      session.before,
      session.restrictionBefore
    );
    flight.done.then(() => {
      releaseCamera(map);
      map.scrollZoom.enable();
      if (session.terrainByUs && getCameraRestriction(map)?.restricted) {
        map.setTerrain(null);
      }
      if (!cancelled) setPhase("idle");
    });
    return () => {
      // a switch-on during the tilt-out lets the tilt-out finish; the new
      // session then starts from wherever the camera is
      cancelled = true;
    };
  }, [map, enabled, terrainSourceId]);

  // the map going away, or the addon leaving the route while on
  useEffect(() => {
    if (!map) return undefined;
    return () => {
      const session = sessionRef.current;
      if (!session) return;
      sessionRef.current = null;
      session.flight?.cancel();
      try {
        releaseCamera(map);
        map.scrollZoom.enable();
        if (session.terrainByUs) map.setTerrain(null);
        map.setVerticalFieldOfView(session.before.fovDeg);
      } catch {
        // the map may already be removed
      }
    };
  }, [map]);

  return { phase };
};
