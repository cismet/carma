import { useEffect } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  getSymbolFadeDuration,
  setSymbolFadeDuration,
} from "@carma-mapping/engines/maplibre";

/**
 * In the 3D view labels and icons fade only while the map moves. 2D keeps the
 * fade all the time.
 *
 * At rest a fade keeps the map drawing for 300 ms after every frame, and a 3D
 * frame draws the whole aerial mesh. The Schwebebahn alone asks for a frame
 * about three times a second, so the 3D view drew nonstop even with nothing
 * moving: about 46 frames/s at rest, 7 without the fade (16.12.2026). That
 * load made a video call on the same machine stutter.
 *
 * While the map moves it draws nonstop anyway, and without a fade MapLibre
 * places every symbol again in every single frame instead of spreading that
 * over several. A layer with 6000 direction arrows turned at 10 frames/s
 * without the fade, 39 with it (22.12.2026).
 */
export const useSymbolFadeWhileMovingIn3d = ({
  map,
  libre3d,
}: {
  map: MaplibreMap | null;
  libre3d: boolean;
}) => {
  useEffect(() => {
    if (!map || !libre3d) return;
    const fade = getSymbolFadeDuration(map);
    const onMoveStart = () => setSymbolFadeDuration(map, fade);
    const onMoveEnd = () => setSymbolFadeDuration(map, 0);
    if (!map.isMoving()) onMoveEnd();
    map.on("movestart", onMoveStart);
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("movestart", onMoveStart);
      map.off("moveend", onMoveEnd);
      setSymbolFadeDuration(map, fade);
    };
  }, [map, libre3d]);
};
