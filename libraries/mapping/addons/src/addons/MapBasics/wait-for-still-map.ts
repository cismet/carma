import type { Map as MaplibreMap } from "maplibre-gl";

/** a map in a hidden tab gets no frames: its flight never ends by itself */
const PATIENCE_MS = 8_000;

/**
 * Resolves once the map stands still, at once when it does already. Call it
 * after the camera call, not before: starting a flight ends the one before
 * with a `moveend` of its own.
 */
export const waitForStillMap = (
  map: Pick<MaplibreMap, "isMoving" | "on" | "off">
): Promise<void> =>
  new Promise((resolve) => {
    if (!map.isMoving()) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      map.off("moveend", finish);
      resolve();
    };
    const timer = setTimeout(finish, PATIENCE_MS);
    map.on("moveend", finish);
  });
