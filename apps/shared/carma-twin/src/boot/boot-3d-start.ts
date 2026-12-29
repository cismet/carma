/**
 * Whether the url opens the map in 3D, read by the entry before the app loads
 * so the tileset runtimes can download alongside the app bundle.
 *
 * Follows `readHashLaunchMode` (`@carma-commons/utils` routing) and the
 * geoportal's default of 3D for the measurement mode (`mm`), in the same
 * order: a finite altitude (`h`, `altitude`), the `3d` flag or a truthy
 * legacy `is3d` mean 3D; a `2d` flag, a truthy `is2d` or a full lat/lng/zoom
 * view mean 2D; otherwise a truthy `mm` decides. That module cannot be imported here:
 * its barrel would put three.js and the Temporal polyfill on the path to the
 * first map. A wrong answer costs little either way: a needless download, or
 * tilesets that load on demand.
 */
const isTruthy = (value: string | null): boolean => {
  if (value === null) return false;
  const normalized = value.trim().toLowerCase();
  return (
    normalized.length > 0 &&
    normalized !== "0" &&
    normalized !== "false" &&
    normalized !== "off"
  );
};

const isFiniteParam = (value: string | null): boolean =>
  value !== null && value.trim() !== "" && Number.isFinite(Number(value));

export const isThreeDStartHash = (hash = window.location.hash): boolean => {
  const params = new URLSearchParams(hash.split("?")[1] ?? "");
  if (["h", "altitude"].some((key) => isFiniteParam(params.get(key)))) {
    return true;
  }
  if (params.has("3d") || isTruthy(params.get("is3d"))) return true;
  if (params.has("2d") || isTruthy(params.get("is2d"))) return false;
  if (["lat", "lng", "zoom"].every((key) => isFiniteParam(params.get(key)))) {
    return false;
  }
  return isTruthy(params.get("mm"));
};
