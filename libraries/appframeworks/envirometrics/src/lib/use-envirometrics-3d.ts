import { useEffect, useRef, useState } from "react";
import type maplibregl from "maplibre-gl";

import { useTerrainWhileCameraFree } from "@carma-mapping/addons";
import { DEFAULT_MAX_PITCH } from "@carma-mapping/engines/maplibre";

type SkySpecification = NonNullable<ReturnType<maplibregl.Map["getSky"]>>;

/**
 * Above the horizon of a tilted view, where the transparent canvas would show
 * the page. No fog, so the ground keeps its colours.
 */
export const DEFAULT_SKY_3D: SkySpecification = {
  "sky-color": "#6ea6d4",
  "horizon-color": "#e4eef5",
  "sky-horizon-blend": 0.7,
  "fog-color": "transparent",
  "fog-ground-blend": 1,
  "atmosphere-blend": 0,
};

export type Envirometrics3dOptions = {
  /** the terrain source the 3D styles bring, e.g. WUPPERTAL_TERRAIN_SOURCE_ID */
  terrainSourceId?: string;
  terrainExaggeration?: number;
  /** the tilt a flat view eases to when 3D opens */
  entryPitch?: number;
  /** the tilt limit close in, from `nearZoom` on */
  maxPitchNear?: number;
  /**
   * The tilt limit further out. A flat view to the horizon from high up
   * would load half the region.
   */
  maxPitchFar?: number;
  /** MapLibre zoom (512 px tiles) from which `maxPitchNear` applies */
  nearZoom?: number;
  /** null draws no sky */
  sky?: SkySpecification | null;
};

const ENTER_DURATION_MS = 1500;
const LEAVE_DURATION_MS = 800;
const PITCH_DOWN_DURATION_MS = 600;

/**
 * Terrain is on and has a tile under the center. Until then MapLibre reports
 * exactly 0 there, which a real ground almost never is.
 */
const isGroundKnown = (map: maplibregl.Map) => {
  if (!map.getTerrain()) return false;
  const ground = map.queryTerrainElevation(map.getCenter());
  return ground !== null && ground !== 0;
};

/**
 * Puts the map's center on the terrain under it, so the camera tilts around
 * the ground and not around a point at sea level below it.
 */
const anchorCenterToGround = (map: maplibregl.Map) => {
  if (!isGroundKnown(map) || map.isMoving()) return;
  const ground = map.queryTerrainElevation(map.getCenter()) as number;
  if (Math.abs(ground - map.getCenterElevation()) < 1) return;
  map.setCenterElevation(ground);
};

/**
 * The 3D view of an envirometrics map on its one MapLibre map: terrain,
 * the tilt on entering, flat and north up on leaving, a sky above the horizon
 * and a tilt limit that depends on the zoom. Returns the tilt limit for
 * LibreMap's `maxPitch`, undefined in 2D.
 */
export const useEnvirometrics3d = (
  map: maplibregl.Map | null,
  is3d: boolean,
  {
    terrainSourceId,
    terrainExaggeration = 1,
    entryPitch = 60,
    maxPitchNear = 85,
    maxPitchFar = DEFAULT_MAX_PITCH,
    nearZoom = 18,
    sky = DEFAULT_SKY_3D,
  }: Envirometrics3dOptions = {}
): number | undefined => {
  useTerrainWhileCameraFree(
    map,
    is3d && terrainSourceId !== undefined,
    terrainSourceId ?? "",
    terrainExaggeration
  );

  // entering: a flat view tilts once the ground under the center is known;
  // a view that comes tilted (a 3D link) keeps its angle
  useEffect(() => {
    if (!map || !is3d) return;
    let done = false;
    const tryTilt = (event?: { type?: string }) => {
      if (done || !map.loaded()) return;
      if (
        terrainSourceId !== undefined &&
        !isGroundKnown(map) &&
        event?.type !== "idle"
      ) {
        return;
      }
      done = true;
      anchorCenterToGround(map);
      if (map.getPitch() !== 0) return;
      map.easeTo({ pitch: entryPitch, duration: ENTER_DURATION_MS });
    };
    const anchor = () => anchorCenterToGround(map);
    tryTilt();
    map.on("terrain", tryTilt);
    map.on("render", tryTilt);
    map.on("idle", tryTilt);
    map.on("terrain", anchor);
    return () => {
      map.off("terrain", tryTilt);
      map.off("render", tryTilt);
      map.off("idle", tryTilt);
      map.off("terrain", anchor);
    };
  }, [map, is3d, entryPitch, terrainSourceId]);

  // leaving: flat and north up again, as the 2D map was
  const wasIs3dRef = useRef(is3d);
  useEffect(() => {
    const was3d = wasIs3dRef.current;
    wasIs3dRef.current = is3d;
    if (!map || is3d || !was3d) return;
    map.easeTo({ pitch: 0, bearing: 0, duration: LEAVE_DURATION_MS });
  }, [map, is3d]);

  // the sky; a rebuilt style comes without it and gets it again.
  // `isStyleLoaded()` also waits for every source, so the `styledata` of a
  // fresh style never passed it; `setSky` only needs the style itself.
  useEffect(() => {
    if (!map || !is3d || !sky) return;
    let before: { sky: ReturnType<maplibregl.Map["getSky"]> } | null = null;
    const styleReady = () => map.style?._loaded === true;
    const apply = () => {
      if (!styleReady()) return;
      const current = map.getSky();
      if (current?.["sky-color"] === sky["sky-color"]) return;
      before ??= { sky: current };
      map.setSky(sky);
    };
    apply();
    map.on("styledata", apply);
    map.on("style.load", apply);
    map.on("idle", apply);
    return () => {
      map.off("styledata", apply);
      map.off("style.load", apply);
      map.off("idle", apply);
      if (before && styleReady()) map.setSky(before.sky);
    };
  }, [map, is3d, sky]);

  // close in the camera may tilt to the horizon, further out it may not
  const [near, setNear] = useState(() =>
    map ? map.getZoom() >= nearZoom : false
  );
  useEffect(() => {
    if (!map || !is3d) return;
    let easingDown = false;
    const onZoom = () => {
      // up is safe at once: a higher limit clamps nothing
      if (map.getZoom() >= nearZoom) setNear(true);
    };
    const onZoomEnd = () => {
      if (map.getZoom() >= nearZoom || easingDown) return;
      if (map.getPitch() <= maxPitchFar) {
        setNear(false);
        return;
      }
      // a lower limit would cut the pitch at once; ease it down first
      easingDown = true;
      map.easeTo({ pitch: maxPitchFar, duration: PITCH_DOWN_DURATION_MS });
      map.once("moveend", () => {
        easingDown = false;
        if (map.getZoom() < nearZoom) setNear(false);
      });
    };
    onZoom();
    onZoomEnd();
    map.on("zoom", onZoom);
    map.on("zoomend", onZoomEnd);
    return () => {
      map.off("zoom", onZoom);
      map.off("zoomend", onZoomEnd);
    };
  }, [map, is3d, nearZoom, maxPitchFar]);

  if (!is3d) return undefined;
  return near ? maxPitchNear : maxPitchFar;
};
