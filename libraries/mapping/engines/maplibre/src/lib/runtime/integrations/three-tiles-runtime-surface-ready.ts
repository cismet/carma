import type { Tile } from "3d-tiles-renderer/core";
import * as THREE from "three";

import { getReadyMeshRegionCut } from "../../core/mesh-tile-coverage";
import { readOrientedTileBounds } from "./three-tiles-bounds";
import { createRootTileDomainClip } from "./three-tiles-root-domain";
import type {
  ThreeTilesRuntimeServices,
  ThreeTilesRuntimeState,
} from "./three-tiles-runtime-context";
import { createTileCutAwayQuery } from "./three-tiles-runtime-cutout";
import type { RuntimeTile } from "./three-tiles-runtime-types";

const OUTSIDE = { intersects: false, errorPixels: 0 };
const UNPROVEN = { intersects: true, errorPixels: Number.POSITIVE_INFINITY };

/**
 * How much coarser than its final detail a mesh may be to stand something on
 * it. At 4 times the final screen error the height under ten places in
 * Wuppertal was at most 1.4 m off (3 px at zoom 17), at 8 times 1.8 m, while
 * the final detail took up to 3 s longer. Buildings get no such margin: a
 * coarser level can leave one out.
 */
const MESH_ERROR_FACTOR = 4;

/**
 * Whether the surface along some scene rays is drawn finely enough to read its
 * height, whatever the rest of the view still loads.
 *
 * Measured against the target the view settles at, not the coarser one it
 * starts with. Anything not provable counts as not ready: unknown bounds, a
 * failed tile, a tile outside the view. The caller falls back on the demand of
 * the whole view then.
 */
export const createThreeTilesSurfaceReady = (
  runtimeState: Pick<
    ThreeTilesRuntimeState,
    | "cutoutTiles"
    | "displayedMeshFrontier"
    | "memoryErrorTarget"
    | "options"
    | "requestedErrorTarget"
    | "runtimeVisible"
    | "tiles"
  >,
  dependencies: Pick<ThreeTilesRuntimeServices, "getTileObserverDemand">
) => {
  const isTileCutAway = createTileCutAwayQuery(runtimeState);
  const clipRootDomain = createRootTileDomainClip(
    () => runtimeState.tiles?.root
  );
  const bounds = new THREE.Box3();
  const boundsToScene = new THREE.Matrix4();
  const localRay = new THREE.Ray();

  return (rays: readonly THREE.Ray[]): boolean => {
    const { tiles } = runtimeState;
    const root = tiles?.rootTileset?.root;
    if (!tiles || !root || !runtimeState.runtimeVisible) return false;

    const demand = (tile: Tile) => {
      const volume = (tile as RuntimeTile).engineData?.boundingVolume;
      if (!volume?.getAABB) return UNPROVEN;
      if (isTileCutAway(tile)) return OUTSIDE;
      readOrientedTileBounds(volume, bounds, boundsToScene);
      if (!clipRootDomain(bounds, boundsToScene)) return OUTSIDE;
      boundsToScene.premultiply(tiles.group.matrixWorld).invert();
      const isHit = rays.some((ray) =>
        localRay.copy(ray).applyMatrix4(boundsToScene).intersectsBox(bounds)
      );
      if (!isHit) return OUTSIDE;
      const observed = dependencies.getTileObserverDemand(tile as RuntimeTile);
      return observed.intersects ? observed : UNPROVEN;
    };

    const { providesTerrain } = runtimeState.options;
    const target =
      Math.max(
        runtimeState.requestedErrorTarget,
        runtimeState.memoryErrorTarget
      ) * (providesTerrain ? MESH_ERROR_FACTOR : 1);
    const cut = getReadyMeshRegionCut(
      root,
      providesTerrain ? runtimeState.displayedMeshFrontier : tiles.visibleTiles,
      target,
      demand
    );
    if (!cut) return false;
    return cut.every((tile) => {
      const { errorPixels } = demand(tile);
      // a tile without children is as fine as the tileset gets
      return tile.children?.length
        ? errorPixels <= target
        : Number.isFinite(errorPixels);
    });
  };
};
