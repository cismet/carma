import { useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { Map as MaplibreMap } from "maplibre-gl";

import { useLibre3dToggle as useLibre3dToggleOnMap } from "@carma-mapping/addons";

import {
  getLibre3d,
  getLibre3dHold2dBase,
  getLibre3dTransition,
  setLibre3d,
  setLibre3dHold2dBase,
  setLibre3dTransition,
} from "../../store/slices/ui";
import { isHandoverCoverDrawn } from "./libre3dBaseHandover";

/**
 * The 3D button on the maplibre map: switches the maplibre 3D mode (see
 * `useLibreLayers`). The behaviour lives in `@carma-mapping/addons`; the
 * geoportal keeps the mode, its transition and the base map handover in the
 * ui slice. Each mode has its own base map, and the map never goes blank
 * between them (see `libre3dBaseHandover`). A 3D link enters without the 2D
 * base map: there is nothing on screen to keep.
 */
export const useLibre3dToggle = (map: MaplibreMap | null) => {
  const dispatch = useDispatch();
  const libre3d = useSelector(getLibre3d);
  const transition = useSelector(getLibre3dTransition);
  const hold2dBase = useSelector(getLibre3dHold2dBase);
  const set3d = useCallback(
    (value: boolean) => dispatch(setLibre3d(value)),
    [dispatch]
  );
  const setTransition = useCallback(
    (value: boolean) => dispatch(setLibre3dTransition(value)),
    [dispatch]
  );
  const setHold2dBase = useCallback(
    (value: boolean) => dispatch(setLibre3dHold2dBase(value)),
    [dispatch]
  );
  return useLibre3dToggleOnMap(map, {
    libre3d,
    transition,
    setLibre3d: set3d,
    setTransition,
    hold2dBase,
    setHold2dBase,
    isBaseHandoverDrawn: isHandoverCoverDrawn,
  });
};
