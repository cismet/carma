/**
 * RUNTIME PATCH OF MAPLIBRE INTERNALS (maplibre-gl on disk is unchanged).
 *
 * MapLibre stores a screen box for every symbol it places. Queries use it to
 * find the symbol, and other labels have to stay clear of it. For symbols lying
 * on the ground (`text-pitch-alignment: map`) it projects the corners of the
 * outline. On a tilted map a symbol below the camera can have corners behind
 * the camera: their projection divides by a negative distance and lands on the
 * opposite side, so the box spans the whole screen. Every click, hover, lasso
 * or snap then finds a symbol that may be a kilometre away.
 *
 * Such a symbol is not on screen, so the guard has it not placed at all.
 *
 * Recheck after a MapLibre upgrade: the spec runs against the shipped class.
 */
import type { Map as MaplibreMap } from "maplibre-gl";

type AnyFunction = (...args: unknown[]) => unknown;

type CollisionIndexPrototype = {
  placeCollisionBox: AnyFunction;
  projectAndGetPerspectiveRatio: AnyFunction;
};

type MapInternals = {
  style?: { placement?: { collisionIndex?: object; setStale: () => void } };
};

const guarded = new WeakSet<object>();

/** Patches the class once; false when it is patched already or has changed. */
export const guardCollisionIndex = (collisionIndex: object): boolean => {
  const prototype = Object.getPrototypeOf(
    collisionIndex
  ) as CollisionIndexPrototype;
  const { placeCollisionBox, projectAndGetPerspectiveRatio } = prototype;
  if (
    guarded.has(prototype) ||
    typeof placeCollisionBox !== "function" ||
    typeof projectAndGetPerspectiveRatio !== "function"
  ) {
    return false;
  }
  guarded.add(prototype);

  // set by any point projected while a box is being placed
  let reachesBehindCamera = false;
  prototype.projectAndGetPerspectiveRatio = function (...args) {
    const projected = projectAndGetPerspectiveRatio.apply(this, args) as {
      signedDistanceFromCamera: number;
    };
    if (projected.signedDistanceFromCamera <= 0) reachesBehindCamera = true;
    return projected;
  };
  prototype.placeCollisionBox = function (...args) {
    reachesBehindCamera = false;
    const placed = placeCollisionBox.apply(this, args) as object;
    return reachesBehindCamera
      ? { ...placed, placeable: false, offscreen: false }
      : placed;
  };
  return true;
};

/**
 * Installs the guard for every map on the page. The class is not exported, so
 * it is taken from the first placement a map finishes; that one is redone.
 */
export const installSymbolBehindCameraGuard = (map: MaplibreMap): void => {
  const install = () => {
    const placement = (map as unknown as MapInternals).style?.placement;
    if (!placement?.collisionIndex) return;
    map.off("render", install);
    if (!guardCollisionIndex(placement.collisionIndex)) return;
    placement.setStale();
    map.triggerRepaint();
  };
  map.on("render", install);
};
