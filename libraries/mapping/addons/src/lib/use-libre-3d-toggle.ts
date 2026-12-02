import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { Easing } from "@carma-commons/math";
import {
  DEFAULT_MAX_PITCH,
  useCameraRestriction,
} from "@carma-mapping/engines/maplibre";

import {
  ADDON_CAMERA_RESTRICTION_PRIORITY,
  setAddonCameraRestriction,
} from "./camera-restriction-overrides";
import { resumeGroundTrackingOnTerrain } from "./ground-tracking";

const ENTER_3D_PITCH = 60;

/**
 * Terrain is on and has a tile under the center. Until then MapLibre reports
 * exactly 0 there (even with the source loaded, the terrain mesh lags a
 * frame). shortcut: treats a real 0 m ground as missing; fine for Wuppertal,
 * revisit if the 3D mode serves terrain at sea level.
 */
const isGroundKnown = (map: MaplibreMap) => {
  if (!map.getTerrain()) return false;
  const ground = map.queryTerrainElevation(map.getCenter());
  return ground !== null && ground !== 0;
};

/**
 * Put the map's center on the terrain under it. MapLibre does that itself
 * before every frame while its ground tracking runs (see `ground-tracking`);
 * this catches what is left, e.g. terrain switched on during a camera move.
 * Left at sea level under a ground 150 m higher, the camera looks zoomed in
 * and tilts around a point below ground. Zoom is kept, so the camera rises
 * with it and the flat view does not change. It runs after a frame is drawn.
 */
const anchorCenterToGround = (map: MaplibreMap) => {
  // a jump would cut a running flight short
  if (!isGroundKnown(map) || map.isMoving()) return;
  const ground = map.queryTerrainElevation(map.getCenter()) as number;
  if (Math.abs(ground - map.getCenterElevation()) < 1) return;
  map.setCenterElevation(ground);
};
// timings and easing taken over from the former Cesium 2D/3D transition, so
// the switch feels the same as before
const ENTER_3D_DURATION_MS = 1500;
const LEAVE_3D_MAX_DURATION_MS = 3000;
const CAMERA_EASING = Easing.CUBIC_IN_OUT;

/** Longer the further the camera is tilted and turned from top down north. */
const leave3dDuration = (map: MaplibreMap) =>
  Math.min(
    LEAVE_3D_MAX_DURATION_MS,
    Math.max(
      Easing.QUADRATIC_OUT(map.getPitch() / 180),
      Easing.QUADRATIC_OUT(Math.abs(map.getBearing()) / 180)
    ) * LEAVE_3D_MAX_DURATION_MS
  );

export type Libre3dToggleState = {
  /** the map shows its 3D view */
  libre3d: boolean;
  /**
   * entering or leaving: the 3D styles lie on the 2D background so the map
   * never goes blank, and the camera stays free until it is flat
   */
  transition: boolean;
  setLibre3d: (libre3d: boolean) => void;
  setTransition: (transition: boolean) => void;
  /**
   * A host whose 2D and 3D modes each have their own base map: while set on
   * the way in, the 2D base map stays on screen over the loading 3D one. The
   * toggle sets it when entering and clears it once `isBaseHandoverDrawn`
   * and the map has loaded; the camera tilts only after that. Without it
   * there is no handover.
   */
  hold2dBase?: boolean;
  setHold2dBase?: (hold2dBase: boolean) => void;
  /** both base maps are in the applied style (the host's handover layer) */
  isBaseHandoverDrawn?: (map: MaplibreMap) => boolean;
  /** the tilt limit in 3D; may change while 3D is on (default: the geoportal's) */
  maxPitch?: number;
  /**
   * MapLibre's `centerClampedToGround` while 3D is on (default: left as the
   * map has it). A host that allows steep tilts passes false: at the end of a
   * gesture MapLibre moves the center to the terrain under the screen middle,
   * in a near-horizontal view a hill kilometres away, and the camera jumps.
   */
  centerClampedToGround?: boolean;
};

const noHandover = () => false;

/**
 * The 3D button of a MapLibre map (geoportal 1.5 behaviour): switches the 3D
 * view. The host keeps `libre3d` and `transition` (redux, react state) and
 * draws its layers from them: while `transition` is set, the 3D styles lie on
 * the 2D background; once it is cleared in 3D, only the 3D background stays.
 *
 * Entering lays the 3D background on the 2D one, so the map never goes
 * blank; with a base map handover (`hold2dBase`) the 2D base map goes first,
 * once the 3D one under it has loaded. The camera tilts once the 3D styles
 * and terrain have loaded and the ground under the center is known (see
 * `anchorCenterToGround`); the 2D background is dropped only once the tilt is
 * done and the map has loaded, because swapping styles stalls the main
 * thread and would make the tilt jump.
 * Leaving loads the 2D background under the still visible 3D one, flattens
 * the camera once that restyle is applied, and only once it is top down and
 * the 2D background has loaded drops the 3D styles and terrain. The 3D layers
 * keep the camera free until it is flat.
 * Entering again tilts back to the pitch and heading the 3D view was left at.
 */
export const useLibre3dToggle = (
  map: MaplibreMap | null,
  {
    libre3d,
    transition,
    setLibre3d,
    setTransition,
    hold2dBase = false,
    setHold2dBase,
    isBaseHandoverDrawn = noHandover,
    maxPitch = DEFAULT_MAX_PITCH,
    centerClampedToGround,
  }: Libre3dToggleState
) => {
  // free = the 3D layers are on the map (camera restriction lifted)
  const cameraRestricted = useCameraRestriction(map)?.restricted ?? true;
  // the 3D camera angle when leaving, restored on the next enter
  const last3dView = useRef<{ pitch: number; bearing: number } | null>(null);

  // the 3D view keeps the camera free from its first frame: a 3D link keeps
  // its tilt and heading instead of being flattened until the 3D layers load.
  // A layout effect, to be in place before the `cameraRestriction` addon's
  // effect restricts the new map.
  const cameraOwner = useRef(Symbol("libre3d")).current;
  // A new limit replaces the request in place, without a gap in which the
  // flat 2D restriction could win.
  useLayoutEffect(() => {
    if (!map || !libre3d) {
      return;
    }
    setAddonCameraRestriction(
      map,
      cameraOwner,
      {
        restricted: false,
        maxPitch,
        ...(centerClampedToGround !== undefined
          ? { centerClampedToGround }
          : {}),
      },
      ADDON_CAMERA_RESTRICTION_PRIORITY.MODE
    );
  }, [map, libre3d, cameraOwner, maxPitch, centerClampedToGround]);
  useLayoutEffect(() => {
    if (!map || !libre3d) {
      return;
    }
    return () => {
      setAddonCameraRestriction(map, cameraOwner, null);
    };
  }, [map, libre3d, cameraOwner]);

  // without it the second 3D click draws a frame from far too close
  useEffect(() => (map ? resumeGroundTrackingOnTerrain(map) : undefined), [map]);

  const entering = libre3d && transition;
  // terrain may come before the camera is free (a mesh asks for it itself)
  useEffect(() => {
    if (!map || !entering) {
      return;
    }
    const anchor = () => anchorCenterToGround(map);
    anchor();
    map.on("terrain", anchor);
    map.on("render", anchor);
    return () => {
      map.off("terrain", anchor);
      map.off("render", anchor);
    };
  }, [map, entering]);

  // the 2D base map goes once the 3D one under it has loaded. `render` and
  // `idle` come after the map has asked for the tiles of the frame, so
  // `loaded()` cannot be true for a base map that has not asked yet.
  useEffect(() => {
    if (!map || !entering || !hold2dBase || !setHold2dBase) {
      return;
    }
    let released = false;
    const release = () => {
      if (released || !isBaseHandoverDrawn(map) || !map.loaded()) return;
      released = true;
      setHold2dBase(false);
    };
    release();
    map.on("render", release);
    map.on("idle", release);
    return () => {
      map.off("render", release);
      map.off("idle", release);
    };
  }, [map, entering, hold2dBase, setHold2dBase, isBaseHandoverDrawn]);

  useEffect(() => {
    if (!map || !entering || cameraRestricted || hold2dBase) {
      return;
    }
    let tilted = false;
    const dropBackground2d = () => {
      map.once("idle", () => setTransition(false));
    };
    const tryTilt = (event?: { type?: string }) => {
      if (tilted) return;
      // the restyle that takes the 2D base map away comes before the tilt
      if (isBaseHandoverDrawn(map)) return;
      // the 3D styles and terrain load first, then the camera tilts
      if (!map.loaded()) return;
      // without terrain there is nothing to wait for but the load itself
      if (!isGroundKnown(map) && event?.type !== "idle") return;
      tilted = true;
      anchorCenterToGround(map);
      // a camera that is already tilted (e.g. from a link) keeps its view
      if (map.getPitch() !== 0) {
        dropBackground2d();
        return;
      }
      map.once("moveend", dropBackground2d);
      map.easeTo({
        // a view left flat would not tilt at all
        pitch: last3dView.current?.pitch || ENTER_3D_PITCH,
        bearing: last3dView.current?.bearing ?? map.getBearing(),
        duration: ENTER_3D_DURATION_MS,
        easing: CAMERA_EASING,
      });
    };
    tryTilt();
    map.on("terrain", tryTilt);
    map.on("render", tryTilt);
    map.on("idle", tryTilt);
    return () => {
      map.off("terrain", tryTilt);
      map.off("render", tryTilt);
      map.off("idle", tryTilt);
    };
  }, [
    map,
    entering,
    cameraRestricted,
    hold2dBase,
    isBaseHandoverDrawn,
    setTransition,
  ]);

  const toggle = useCallback(() => {
    if (libre3d) {
      setHold2dBase?.(false);
      setTransition(true);
      setLibre3d(false);
      const leave = () => setTransition(false);
      // the 3D background goes once the 2D one under it has loaded for the
      // flat view; see the release above for why `render` and `idle`
      const leaveOnceLoaded = () => {
        const check = () => {
          if (!map?.loaded()) return;
          map.off("render", check);
          map.off("idle", check);
          leave();
        };
        map?.on("render", check);
        map?.on("idle", check);
      };
      if (map) {
        last3dView.current = {
          pitch: map.getPitch(),
          bearing: map.getBearing(),
        };
      }
      if (!map || (map.getPitch() === 0 && map.getBearing() === 0)) {
        leave();
        return;
      }
      let started = false;
      const flatten = () => {
        if (started) {
          return;
        }
        started = true;
        map.off("styledata", afterRestyle);
        map.once("moveend", leaveOnceLoaded);
        map.easeTo({
          pitch: 0,
          bearing: 0,
          duration: leave3dDuration(map),
          easing: CAMERA_EASING,
        });
      };
      // start once the restyle is applied: it stalls the main thread, and a
      // flight started before it would skip half its frames
      const afterRestyle = () => requestAnimationFrame(flatten);
      map.once("styledata", afterRestyle);
      // without a base map to switch (none of its own in 3D, or none at all)
      // no restyle (and no styledata) comes; by the second frame it would have
      requestAnimationFrame(() => requestAnimationFrame(flatten));
      return;
    }
    setHold2dBase?.(true);
    setTransition(true);
    setLibre3d(true);
  }, [libre3d, map, setLibre3d, setTransition, setHold2dBase]);

  return { libre3d, toggle };
};
