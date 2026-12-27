import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type maplibregl from "maplibre-gl";

import {
  DEFAULT_HASH_LAUNCH_FLAG_2D_KEY,
  DEFAULT_HASH_LAUNCH_FLAG_3D_KEY,
} from "@carma-commons/utils";
import {
  ADDON_CAMERA_RESTRICTION_PRIORITY,
  setAddonCameraRestriction,
  useLibre3dToggle,
  useTerrainWhileCameraFree,
} from "@carma-mapping/addons";
import {
  DEFAULT_MAX_PITCH,
  WUPPERTAL_TERRAIN_SOURCE_ID,
} from "@carma-mapping/engines/maplibre";
import {
  SCENE_VIEW_STATE_TWO_D_UNSUPPORTED_HASH_PARAMS,
  useHashState,
} from "@carma-providers/hash-state";

/** what the 3D view of an envirometrics map shares with its app */
export type Envirometrics3dContextValue = {
  /** the map shows its 3D view */
  is3d: boolean;
  /**
   * entering or leaving 3D: the 3D layers lie on the 2D background until the
   * camera has tilted (or is flat again)
   */
  transition: boolean;
  /**
   * entering 3D from a link: no 2D map is on screen yet, so the 2D background
   * stays out. The tilt waits for every tile on the map, and a base map
   * server that does not answer would keep the view top down.
   */
  enteringFromLink: boolean;
  /** the tilt limit of the 3D view (the top of the ramp, if there is one) */
  maxPitch: number;
  /** the one MapLibre map, 2D and 3D */
  map: maplibregl.Map | null;
  setMap: (map: maplibregl.Map | null) => void;
  toggle3d: () => void;
};

const Envirometrics3dContext =
  createContext<Envirometrics3dContextValue | null>(null);

const TERRAIN_EXAGGERATION = 1;

/** a tilt limit that grows with the zoom, see `Envirometrics3dProvider` `tiltRamp` */
export type EnvirometricsTiltRamp = {
  /** MapLibre zoom (512 px tiles, the url's zoom minus 1) where the ramp starts */
  fromZoom: number;
  /** the limit at the map's closest zoom */
  maxPitch: number;
};

/** how close to the ramp a camera counts as sitting on it */
const RAMP_EDGE_TOLERANCE_DEG = 0.5;

/**
 * The tilt ramp of the 3D view, applied to every camera update (wheel, drag,
 * animation) through MapLibre's `transformCameraUpdate`, so it never stops a
 * running zoom. Below `fromZoom` the limit is the geoportal's; from there it
 * grows evenly to `maxPitch` at the map's max zoom.
 *
 * - No update may tilt past the ramp at its zoom, so zooming out brings a
 *   steep camera down along the ramp.
 * - A camera sitting on the ramp follows it while the zoom changes and
 *   nothing else asks for a new tilt: zooming in tilts up towards the
 *   horizon, zooming out tilts down. An animation with a tilt of its own
 *   (home, the 3D entry) keeps it, capped by the ramp.
 * - A flatter camera stays as it is.
 *
 * Returns the hard limit the camera restriction has to allow.
 */
const useTiltRamp = (
  map: maplibregl.Map | null,
  active: boolean,
  ramp: EnvirometricsTiltRamp | undefined
): number => {
  const fromZoom = ramp?.fromZoom;
  const rampMaxPitch = ramp?.maxPitch;
  useEffect(() => {
    if (
      !map ||
      !active ||
      fromZoom === undefined ||
      rampMaxPitch === undefined
    ) {
      return;
    }
    const limitAt = (zoom: number) => {
      const toZoom = map.getMaxZoom();
      if (zoom <= fromZoom || toZoom <= fromZoom) return DEFAULT_MAX_PITCH;
      const t = Math.min(1, (zoom - fromZoom) / (toZoom - fromZoom));
      return DEFAULT_MAX_PITCH + (rampMaxPitch - DEFAULT_MAX_PITCH) * t;
    };
    // the tilt the last update asked for, before the ramp changed it; with
    // terrain on, MapLibre keeps that request apart from the drawn camera
    let lastRequestedPitch: number | undefined;
    map.transformCameraUpdate = (next) => {
      const { zoom: zoomBefore, pitch: pitchBefore } = map.transform;
      const limit = limitAt(next.zoom);
      const tiltRequested =
        lastRequestedPitch !== undefined &&
        Math.abs(next.pitch - lastRequestedPitch) > 1e-6;
      lastRequestedPitch = next.pitch;
      const onRamp =
        pitchBefore >= limitAt(zoomBefore) - RAMP_EDGE_TOLERANCE_DEG;
      // also without a zoom change: a wheel zoom over terrain ends with one
      // more update that carries the tilt asked for at its start
      if (onRamp && !tiltRequested) return { pitch: limit };
      if (next.pitch > limit) return { pitch: limit };
      return {};
    };
    const onMoveEnd = () => {
      lastRequestedPitch = undefined;
    };
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
      map.transformCameraUpdate = null;
    };
  }, [map, active, fromZoom, rampMaxPitch]);
  return rampMaxPitch ?? DEFAULT_MAX_PITCH;
};

/** the coarsest terrain tile zoom MapLibre may judge "camera underground" by */
const MIN_LIFT_TERRAIN_ZOOM = 14;

/**
 * MapLibre lifts a camera that is below the ground, on every camera update
 * (`_elevateCameraIfInsideTerrain`), and lifting means zooming out. It reads
 * the ground under the camera from the finest terrain tile loaded so far;
 * early in a load that is a coarse one whose smoothed hills lie far above a
 * valley street (the z10 tile says 245 m where the street is at 152 m). A
 * steep camera a few metres over the street then counts as underground and
 * the view zooms out by itself. Here the lift runs only once the tile under
 * the camera is fine enough to tell.
 */
const useLiftOnFineTerrainOnly = (
  map: maplibregl.Map | null,
  active: boolean
) => {
  useEffect(() => {
    if (!map || !active) return;
    const lift = map._elevateCameraIfInsideTerrain;
    map._elevateCameraIfInsideTerrain = (tr) => {
      const terrain = map.terrain as maplibregl.Map["terrain"] | null;
      if (terrain) {
        const { tileID } = terrain._getOverscaledTileIDFromLngLatZoom(
          tr.getCameraLngLat(),
          tr.zoom
        );
        // no tile at all yet: MapLibre's typing says there always is one
        const tile = terrain.getTerrainData(tileID).tile as
          | { tileID: { canonical: { z: number } } }
          | undefined;
        if (!tile || tile.tileID.canonical.z < MIN_LIFT_TERRAIN_ZOOM) {
          return {};
        }
      }
      return lift.call(map, tr);
    };
    return () => {
      map._elevateCameraIfInsideTerrain = lift;
    };
  }, [map, active]);
};

/**
 * The 3D view of an envirometrics map, with the geoportal 1.5 behaviour: one
 * MapLibre map for 2D and 3D, the 3D button tilts it and swaps the background
 * for the app's 3D layers (see `EnvirometricsMap` `libre3dLayers`), the
 * camera is free and terrain is on only while 3D is shown. The `3d` launch
 * flag in the hash carries the mode across reloads and links.
 */
export const Envirometrics3dProvider = ({
  initial3d = false,
  terrainSource = WUPPERTAL_TERRAIN_SOURCE_ID,
  tiltRamp,
  children,
}: {
  /** open in 3D, e.g. from the `3d` flag of a link */
  initial3d?: boolean;
  /** the terrain source the 3D styles bring */
  terrainSource?: string;
  /**
   * a tilt limit that grows with the zoom; without it the limit is the
   * geoportal's everywhere
   */
  tiltRamp?: EnvirometricsTiltRamp;
  children: ReactNode;
}) => {
  const [is3d, setIs3d] = useState(initial3d);
  // a 3D link enters like the button does: 3D layers first, then the tilt
  const [transition, setTransition] = useState(initial3d);
  const [enteringFromLink, setEnteringFromLink] = useState(initial3d);
  // over once the 3D view is there, or left before it was
  useEffect(() => {
    if (!is3d || !transition) setEnteringFromLink(false);
  }, [is3d, transition]);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const { updateHashState } = useHashState();

  const cameraFree = is3d || transition;
  const maxPitch = useTiltRamp(map, cameraFree, tiltRamp);
  useLiftOnFineTerrainOnly(map, cameraFree);

  const { toggle } = useLibre3dToggle(map, {
    libre3d: is3d,
    transition,
    setLibre3d: setIs3d,
    setTransition,
    maxPitch,
    // at the end of a gesture MapLibre would move the center to the terrain
    // under the screen middle; in a steep view that is a hill kilometres
    // away and the camera is thrown there (FreeCamera turns it off as well)
    centerClampedToGround: false,
  });
  useTerrainWhileCameraFree(map, true, terrainSource, TERRAIN_EXAGGERATION);

  // the flat map keeps its camera north-up and flat (CarmaMap restrictCamera);
  // the 3D layers keep it free until a leaving camera is flat again, as the
  // geoportal's cameraRestriction addon does with "unless3dLayersActive"
  const cameraOwner = useRef(Symbol("envirometrics3d")).current;
  // a new limit replaces the request in place; dropping it in between would
  // let the flat 2D restriction win for a moment and snap the camera flat.
  // The center stays off the ground here too, for a gesture while leaving
  useEffect(() => {
    if (!map || !cameraFree) return;
    setAddonCameraRestriction(
      map,
      cameraOwner,
      { restricted: false, maxPitch, centerClampedToGround: false },
      ADDON_CAMERA_RESTRICTION_PRIORITY.ROUTE
    );
  }, [map, cameraFree, cameraOwner, maxPitch]);
  useEffect(() => {
    if (!map || !cameraFree) return;
    return () => {
      setAddonCameraRestriction(map, cameraOwner, null);
    };
  }, [map, cameraFree, cameraOwner]);

  // the hash follows the mode; skip the first run, the url already says it.
  // Pitch and bearing stay: this write is a location.replace, the map reads
  // it back as a popstate, and a missing pitch would snap the camera flat
  // before the leave ease starts. The map's own writes drop them once flat.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (is3d) {
      updateHashState(
        { [DEFAULT_HASH_LAUNCH_FLAG_3D_KEY]: "" },
        {
          label: "envirometrics:enter3d",
          clearStateKeys: [DEFAULT_HASH_LAUNCH_FLAG_2D_KEY],
          replace: true,
        }
      );
      return;
    }
    updateHashState(undefined, {
      label: "envirometrics:leave3d",
      clearStateKeys: [
        DEFAULT_HASH_LAUNCH_FLAG_3D_KEY,
        ...SCENE_VIEW_STATE_TWO_D_UNSUPPORTED_HASH_PARAMS,
      ],
      replace: true,
    });
  }, [is3d, updateHashState]);

  const handleSetMap = useCallback(
    (instance: maplibregl.Map | null) => setMap(instance),
    []
  );

  const value = useMemo(
    () => ({
      is3d,
      transition,
      enteringFromLink,
      maxPitch,
      map,
      setMap: handleSetMap,
      toggle3d: toggle,
    }),
    [is3d, transition, enteringFromLink, maxPitch, map, handleSetMap, toggle]
  );

  return (
    <Envirometrics3dContext.Provider value={value}>
      {children}
    </Envirometrics3dContext.Provider>
  );
};

/**
 * The 3D view of the surrounding `Envirometrics3dProvider`; null without one
 * (a map that is 2D only).
 */
export const useEnvirometrics3d = (): Envirometrics3dContextValue | null =>
  useContext(Envirometrics3dContext);
