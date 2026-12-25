import { describe, expect, it, vi } from "vitest";
import { BoxGeometry, Group, Mesh, Vector3 } from "three";

import type { SharedThreeSceneRuntime } from "../../core/shared-three-scene-types";
import {
  isSurfaceLoadingAt,
  pickTopSurfaceAltitude,
  surfaceBaseMode,
} from "./shared-three-surface-height";

const METERS_PER_DEGREE = 111_320;

/** Near 0/0: scene x/z in metres east/north, y the altitude in metres. */
const project = (
  [longitude, latitude]: [number, number],
  altitude = 0,
  target = new Vector3()
) =>
  target.set(
    longitude * METERS_PER_DEGREE,
    altitude,
    -latitude * METERS_PER_DEGREE
  );

/** A building `height` metres tall whose footprint is centred `eastMeters` east of 0/0. */
const buildingRuntime = (
  eastMeters: number,
  width: number,
  height: number
): SharedThreeSceneRuntime => {
  const root = new Group();
  const building = new Mesh(new BoxGeometry(width, height, width));
  building.position.set(eastMeters, height / 2, 0);
  root.add(building);
  root.updateMatrixWorld(true);
  return {
    id: `building-${eastMeters}`,
    originLngLat: [0, 0],
    root,
    getActiveTileVolumes: () => [],
    update: () => undefined,
  };
};

describe("surfaceBaseMode", () => {
  const lod2 = { ...buildingRuntime(0, 10, 20), getEcefFrame: () => null };
  const dem = { ...buildingRuntime(0, 10, 1), providesTerrain: true };

  it("ignores the shadow simulation terrain in LoD2 and without tiles", () => {
    expect(surfaceBaseMode([lod2])).toBe("lod2");
    expect(surfaceBaseMode([dem, lod2])).toBe("lod2");
    expect(surfaceBaseMode([dem])).toBeNull();
  });

  it("recognises terrain-providing tiles even alongside buildings", () => {
    expect(surfaceBaseMode([lod2, { ...lod2, providesTerrain: true }])).toBe(
      "mesh"
    );
  });
});

describe("pickTopSurfaceAltitude", () => {
  it("returns the roof of a building under the point", () => {
    const runtimes = [buildingRuntime(0, 10, 20)];
    expect(pickTopSurfaceAltitude(runtimes, project, [0, 0])).toBeCloseTo(20);
  });

  it("reaches a roof next to the point through the 3 m ring", () => {
    // footprint from 2 m to 8 m east: only the ring sample at 3 m lands on it
    const runtimes = [buildingRuntime(5, 6, 20)];
    expect(pickTopSurfaceAltitude(runtimes, project, [0, 0])).toBeCloseTo(20);
  });

  it("returns null when nothing is drawn near the point", () => {
    const runtimes = [buildingRuntime(50, 10, 20)];
    expect(pickTopSurfaceAltitude(runtimes, project, [0, 0])).toBeNull();
  });

  it("ignores hidden content", () => {
    const runtime = buildingRuntime(0, 10, 20);
    runtime.root.children[0].visible = false;
    expect(pickTopSurfaceAltitude([runtime], project, [0, 0])).toBeNull();
  });

  it("takes the highest of a building and a terrain answering heights", () => {
    const terrain: SharedThreeSceneRuntime = {
      id: "terrain",
      originLngLat: [0, 0],
      root: new Group(),
      providesTerrain: true,
      getDrawnElevation: () => 5,
      update: () => undefined,
    };
    expect(pickTopSurfaceAltitude([terrain], project, [0, 0])).toBe(5);
    expect(
      pickTopSurfaceAltitude(
        [terrain, buildingRuntime(0, 10, 20)],
        project,
        [0, 0]
      )
    ).toBeCloseTo(20);
  });
});

describe("isSurfaceLoadingAt", () => {
  const runtime = (
    demand: number,
    isSurfaceReadyAlong?: SharedThreeSceneRuntime["isSurfaceReadyAlong"]
  ): SharedThreeSceneRuntime => ({
    ...buildingRuntime(0, 10, 20),
    getRequestDemand: () => demand,
    isSurfaceReadyAlong,
  });

  it("does not ask about the place once nothing loads any more", () => {
    const isReady = vi.fn(() => false);
    expect(isSurfaceLoadingAt([runtime(0, isReady)], project, [0, 0])).toBe(
      false
    );
    expect(isReady).not.toHaveBeenCalled();
  });

  it("is done once the place is final, although the view still loads", () => {
    expect(isSurfaceLoadingAt([runtime(5, () => true)], project, [0, 0])).toBe(
      false
    );
    expect(isSurfaceLoadingAt([runtime(5, () => false)], project, [0, 0])).toBe(
      true
    );
  });

  it("waits for every surface, and for the view of one that cannot tell", () => {
    const ready = runtime(5, () => true);
    expect(isSurfaceLoadingAt([ready, runtime(5)], project, [0, 0])).toBe(true);
    expect(isSurfaceLoadingAt([ready, runtime(0)], project, [0, 0])).toBe(
      false
    );
  });

  it("asks along the rays the height is picked with", () => {
    const isReady = vi.fn(() => true);
    isSurfaceLoadingAt([runtime(5, isReady)], project, [0, 0]);
    const rays = (isReady.mock.calls as unknown[][])[0][0] as {
      origin: Vector3;
      direction: Vector3;
    }[];
    expect(rays).toHaveLength(9);
    expect(rays[0].direction.y).toBe(-1);
    expect(Math.hypot(rays[0].origin.x, rays[0].origin.z)).toBeCloseTo(0);
    expect(Math.hypot(rays[1].origin.x, rays[1].origin.z)).toBeCloseTo(3);
  });
});
