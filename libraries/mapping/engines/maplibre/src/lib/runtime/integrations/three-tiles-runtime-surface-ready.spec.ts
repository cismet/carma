// @vitest-environment jsdom
import type { Tile } from "3d-tiles-renderer/core";
import { Box3, Group, Ray, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { createThreeTilesSurfaceReady } from "./three-tiles-runtime-surface-ready";
import type { RuntimeTile } from "./three-tiles-runtime-types";

type State = Parameters<typeof createThreeTilesSurfaceReady>[0];

const FINAL_TARGET = 2;

const tile = (
  [west, east]: [number, number],
  { loaded = true, children = [] as RuntimeTile[] } = {}
): RuntimeTile => {
  const bounds = new Box3(new Vector3(west, 0, -10), new Vector3(east, 20, 10));
  return {
    refine: "REPLACE",
    children,
    internal: {
      hasContent: true,
      hasRenderableContent: true,
      hasUnrenderableContent: false,
      loadingState: loaded ? 4 : 1,
    },
    engineData: {
      boundingVolume: { getAABB: (target: Box3) => target.copy(bounds) },
    },
  } as unknown as RuntimeTile;
};

/** A straight-down ray, as the surface pick shoots it. */
const above = (x: number) =>
  new Ray(new Vector3(x, 9000, 0), new Vector3(0, -1, 0));

const fixture = (
  root: RuntimeTile,
  drawn: RuntimeTile[],
  {
    errors = new Map<Tile, number>(),
    outOfView = [] as RuntimeTile[],
    memoryErrorTarget = FINAL_TARGET,
    providesTerrain = true,
  } = {}
) => {
  const group = new Group();
  const state = {
    cutoutTiles: { isActive: () => false, getRevision: () => 0 },
    displayedMeshFrontier: new Set<Tile>(providesTerrain ? drawn : []),
    memoryErrorTarget,
    options: { providesTerrain },
    requestedErrorTarget: FINAL_TARGET,
    runtimeVisible: true,
    tiles: {
      group,
      root,
      rootTileset: { root },
      visibleTiles: new Set<Tile>(drawn),
    },
  } as unknown as State;
  const isReady = createThreeTilesSurfaceReady(state, {
    getTileObserverDemand: vi.fn((candidate: RuntimeTile) => ({
      intersects: !outOfView.includes(candidate),
      errorPixels: errors.get(candidate) ?? 1,
    })),
  });
  return { state, group, isReady };
};

describe("createThreeTilesSurfaceReady", () => {
  it("is ready where the final tile is drawn while a neighbour still loads", () => {
    const here = tile([-100, 0]);
    const loading = tile([0, 100], { loaded: false });
    const root = tile([-100, 100], { children: [here, loading] });
    const { isReady } = fixture(root, [here], { errors: new Map([[root, 9]]) });
    expect(isReady([above(-50)])).toBe(true);
    expect(isReady([above(50)])).toBe(false);
    // one sample of the ring reaches into the tile that still loads
    expect(isReady([above(-1), above(1)])).toBe(false);
  });

  it("does not take a coarse stand-in for the final detail", () => {
    const fine = tile([-100, 100], { loaded: false });
    const root = tile([-100, 100], { children: [fine] });
    const errors = new Map([[root, 9]]);
    expect(fixture(root, [root], { errors }).isReady([above(0)])).toBe(false);
    // a mesh a little short of its final detail is good enough to stand on
    expect(
      fixture(root, [root], { errors: new Map([[root, 8]]) }).isReady([
        above(0),
      ])
    ).toBe(true);
    // short on memory the view settles at a coarser target, and so does this
    expect(
      fixture(root, [root], { errors, memoryErrorTarget: 4 }).isReady([
        above(0),
      ])
    ).toBe(true);
  });

  it("takes a drawn tile without children as final, whatever its error", () => {
    const root = tile([-100, 100]);
    const { isReady } = fixture(root, [root], { errors: new Map([[root, 9]]) });
    expect(isReady([above(0)])).toBe(true);
  });

  it("proves nothing for a place outside the view", () => {
    const root = tile([-100, 100]);
    const { isReady } = fixture(root, [root], { outOfView: [root] });
    expect(isReady([above(0)])).toBe(false);
  });

  it("has nothing to wait for beside the tileset", () => {
    const root = tile([-100, 100], { loaded: false });
    expect(fixture(root, []).isReady([above(500)])).toBe(true);
  });

  it("reads the drawn tiles of a tileset that is no terrain", () => {
    const root = tile([-100, 100]);
    const options = { providesTerrain: false };
    expect(fixture(root, [root], options).isReady([above(0)])).toBe(true);
    expect(fixture(root, [], options).isReady([above(0)])).toBe(false);
  });

  it("waits for the final detail of buildings", () => {
    const fine = tile([-100, 100], { loaded: false });
    const root = tile([-100, 100], { children: [fine] });
    const ready = (error: number) =>
      fixture(root, [root], {
        errors: new Map([[root, error]]),
        providesTerrain: false,
      }).isReady([above(0)]);
    expect(ready(3)).toBe(false);
    expect(ready(2)).toBe(true);
  });

  it("follows the tileset's place in the scene", () => {
    const here = tile([-100, 0]);
    const loading = tile([0, 100], { loaded: false });
    const root = tile([-100, 100], { children: [here, loading] });
    const { isReady, group } = fixture(root, [here], {
      errors: new Map([[root, 9]]),
    });
    group.position.x = 200;
    group.updateMatrixWorld(true);
    expect(isReady([above(150)])).toBe(true);
    expect(isReady([above(250)])).toBe(false);
  });

  it("is not ready before the tileset is there or while it is hidden", () => {
    const root = tile([-100, 100]);
    const { state, isReady } = fixture(root, [root]);
    Object.assign(state, { runtimeVisible: false });
    expect(isReady([above(0)])).toBe(false);
    Object.assign(state, { runtimeVisible: true, tiles: null });
    expect(isReady([above(0)])).toBe(false);
  });
});
