import type { Tile } from "3d-tiles-renderer/core";
import {
  isLoadedMesh,
  isMeshTileUnconditionallyRefined,
  meshTileAncestors,
  LOADED,
} from "./mesh-tile-coverage";

/** Count drawable mesh generations, excluding external JSON/container nodes. */
export const meshContentLevel = (tile: Tile): number => {
  let level = -1;
  for (let current: Tile | null = tile; current; current = current.parent)
    if (
      current.internal?.hasRenderableContent &&
      !isMeshTileUnconditionallyRefined(current)
    )
      level++;
  return Math.max(0, level);
};

/** Final publication invariant, independent of traversal and cached selections.
 * No ancestor of a visible tile may contribute a second, coarser shadow surface.
 */
export function excludeMeshReceiverAncestors(
  candidates: ReadonlySet<Tile>,
  visible: ReadonlySet<Tile>
): Set<Tile> {
  const ancestors = new Set<Tile>();
  for (const receiver of visible)
    for (const parent of meshTileAncestors(receiver)) ancestors.add(parent);
  return new Set([...candidates].filter((tile) => !ancestors.has(tile)));
}

/** A resident coarser payload may cast for its offscreen subtree while the finer
 * casters under it stream, so the shadow sharpens with loading instead of
 * missing. Beyond this geometric error (metres) a stand-in distorts more than
 * it helps; such a subtree waits for its final casters.
 */
export const MESH_SHADOW_STAND_IN_MAX_GEOMETRIC_ERROR = 2.5;

/** Query only offscreen geometry casting into the fixed visible receiver cut.
 * Metadata is traversed to the receiver's target generation before downloading
 * payloads. Receivers own their complete subtrees; shadows never refine them.
 * A terminal leaf is the finest geometry its source has and casts even when it
 * is coarser than its receivers. Incomplete regions borrow the nearest resident
 * stand-in; coarse intermediates are never requested for that.
 */
export function selectMeshShadowRetrieval(
  root: Tile,
  receivers: ReadonlySet<Tile>,
  previous: ReadonlySet<Tile>,
  targetError: number,
  demand: (tile: Tile) => {
    intersects: boolean;
    errorPixels: number;
    receiverGeometricError: number;
    receiverContentLevel?: number;
  },
  inView: (tile: Tile) => boolean = () => false
) {
  const receiverAncestors = new Set<Tile>();
  const retainedAncestors = new Set<Tile>();
  const requests = new Set<Tile>();
  const support = new Set<Tile>();
  const unpreparedParents = new Set<Tile>();
  const blocked = new Set<Tile>();
  for (const tile of receivers)
    for (const parent of meshTileAncestors(tile)) receiverAncestors.add(parent);
  for (const tile of previous)
    for (const parent of meshTileAncestors(tile)) retainedAncestors.add(parent);
  // complete: every caster is final. covered: every relevant region casts,
  // final or through a resident stand-in.
  type Cut = {
    tiles: Tile[];
    complete: boolean;
    covered: boolean;
    missing: Tile[];
  };
  const empty = (): Cut => ({
    tiles: [],
    complete: true,
    covered: true,
    missing: [],
  });
  const absent = (missing: Tile[]): Cut => ({
    tiles: [],
    complete: false,
    covered: false,
    missing,
  });
  const visit = (tile: Tile, owner = tile.parent): Cut => {
    // The observer supplies both colour and shadow geometry for this subtree.
    if (receivers.has(tile)) return empty();
    const anchored = receiverAncestors.has(tile);
    const wanted = demand(tile);
    if (!anchored && !wanted.intersects) return empty();
    if (!tile.internal || !tile.traversal) {
      if (owner) unpreparedParents.add(owner);
      return absent([tile]);
    }
    const internal = tile.internal;
    const children = tile.children ?? [];
    if (internal.hasUnrenderableContent && internal.loadingState !== LOADED) {
      requests.add(tile);
      return absent([tile]);
    }
    const observerOwned = inView(tile);
    const content =
      internal.hasRenderableContent && !isMeshTileUnconditionallyRefined(tile);
    const offscreenContent = content && !anchored && !observerOwned;
    const level = meshContentLevel(tile);
    const requiredLevel = wanted.receiverContentLevel ?? -1;
    // The source has nothing finer than a terminal leaf. Requiring a deeper
    // generation there would drop the caster for good instead of using it.
    const terminal = children.length === 0;
    const eligible =
      offscreenContent &&
      (terminal ||
        (requiredLevel >= 0
          ? level >= requiredLevel
          : tile.geometricError <= wanted.receiverGeometricError &&
            wanted.errorPixels <= targetError));
    const retained = retainedAncestors.has(tile);
    if (eligible && !retained) {
      support.add(tile);
      const loaded = isLoadedMesh(tile);
      if (!loaded) requests.add(tile);
      return loaded
        ? { tiles: [tile], complete: true, covered: true, missing: [] }
        : absent([tile]);
    }
    if (terminal) {
      if (observerOwned || (!internal.hasContent && !content)) return empty();
      blocked.add(tile);
      return absent([tile]);
    }
    const cuts = children.map((child) => visit(child, tile));
    const complete = cuts.every((cut) => cut.complete);
    const covered = cuts.every((cut) => cut.covered);
    const descendants = cuts.flatMap((cut) => cut.tiles);
    const missing = cuts.flatMap((cut) => cut.missing);
    // Only resident payloads stand in; requests still target the final cut.
    // The stand-in replaces its whole subtree, so no region casts twice.
    const standIn = (): Cut | undefined => {
      if (
        !offscreenContent ||
        !isLoadedMesh(tile) ||
        !(tile.geometricError <= MESH_SHADOW_STAND_IN_MAX_GEOMETRIC_ERROR)
      )
        return undefined;
      support.add(tile);
      return { tiles: [tile], complete: false, covered: true, missing };
    };
    // Ancestors that contain visible receivers are navigation paths, never
    // caster payloads. Only the directly replacing caster family waits together.
    const family =
      content &&
      !anchored &&
      tile.refine === "REPLACE" &&
      (eligible || level + 1 >= requiredLevel);
    if (family && !complete) {
      if (covered)
        return { tiles: descendants, complete: false, covered, missing };
      return standIn() ?? absent(missing);
    }
    if (tile.refine === "ADD" && content && !anchored && eligible) {
      support.add(tile);
      const loaded = isLoadedMesh(tile);
      if (!loaded) requests.add(tile);
      return {
        tiles: loaded ? [tile, ...descendants] : descendants,
        complete: loaded && complete,
        covered: loaded && covered,
        missing: loaded ? missing : [tile, ...missing],
      };
    }
    if (!covered) {
      const borrowed = standIn();
      if (borrowed) return borrowed;
    }
    return { tiles: descendants, complete, covered, missing };
  };
  const cut = visit(root);
  return {
    requests,
    support,
    unpreparedParents,
    blocked,
    casters: new Set(cut.tiles),
    converged: cut.complete,
    missing: cut.missing,
  };
}
