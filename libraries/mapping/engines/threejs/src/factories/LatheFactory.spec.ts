import { MercatorCoordinate } from "maplibre-gl";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Carma3dConfig, MappedFeature } from "../types";
import { recolorCrowns } from "./crownColors";
import {
  buildLatheInstances,
  type CrownDetailView,
  updateLatheCrownDetail,
} from "./LatheFactory";

// Crowns 6 m wide (radius 3), their middle 6.5 m above the ground.
const config: Carma3dConfig = {
  sourceId: "trees",
  sourceLayer: "trees",
  defaultType: "CONICAL",
  trunkColors: ["#5c3a1e"],
  typeMap: {
    CONICAL: {
      profileName: "conical",
      defaultColor: "#1f5f1f",
      baseDims: { height: 10, radius: 3 },
      trunkFrac: 0.3,
    },
  },
};
const CROWN_MID = 6.5;

const ORIGIN: [number, number] = [7.2, 51.2];
const METRES_PER_DEGREE = 111_200;

/** A tree `north` metres north and `east` metres east of the origin. */
const tree = (
  sourceIndex: number,
  north: number,
  east = 0,
  color = "#ff0000"
): MappedFeature => ({
  type: "CONICAL",
  lng:
    ORIGIN[0] +
    east / (METRES_PER_DEGREE * Math.cos((ORIGIN[1] * Math.PI) / 180)),
  lat: ORIGIN[1] + north / METRES_PER_DEGREE,
  elevation: 0,
  heightVar: 1,
  diameterVar: 1,
  rotation: 0,
  color,
  ring: null,
  heightMax: 10,
  radiusMax: 3,
  _sourceIndex: sourceIndex,
});

const build = (features: MappedFeature[]) => {
  const scene = new THREE.Scene();
  const origin = MercatorCoordinate.fromLngLat(ORIGIN, 0);
  const stats = buildLatheInstances(
    features,
    scene,
    origin,
    origin.meterInMercatorCoordinateUnits(),
    config
  );
  return { scene, stats };
};

// A 90° view 1000 px high: a crown 6 m wide is 3000 / distance px wide, so
// full up to 250 m, coarse up to 3 km, left out beyond.
const SIZE = 1000;

/** Scene-local metres: x east, y up, z south. */
const viewFrom = (
  position: [number, number, number],
  target: [number, number, number]
): CrownDetailView => {
  const camera = new THREE.PerspectiveCamera(90, 1, 1, 100_000);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  return {
    projection: camera.projectionMatrix
      .clone()
      .multiply(camera.matrixWorldInverse),
    width: SIZE,
    height: SIZE,
  };
};
const lookingNorth = viewFrom([0, CROWN_MID, 0], [0, CROWN_MID, -1]);

const mesh = (scene: THREE.Scene, name: string): THREE.InstancedMesh =>
  scene.getObjectByName(name) as THREE.InstancedMesh;

/** The source features a mesh draws, in instance order. */
const drawn = (scene: THREE.Scene, name: string): number[] => {
  const instances = mesh(scene, name);
  expect(
    (instances.userData["sourceIndices"] as number[]).length,
    `${name}: one source index per drawn instance`
  ).toBe(instances.count);
  return instances.userData["sourceIndices"] as number[];
};

const colorAt = (scene: THREE.Scene, name: string, index: number): string => {
  const color = new THREE.Color();
  mesh(scene, name).getColorAt(index, color);
  return `#${color.getHexString()}`;
};

beforeEach(() => {
  // no lightness offset, so a crown shows its feature's colour as it is
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("updateLatheCrownDetail", () => {
  it("draws a near crown full, a far one coarse and leaves out one narrower than a pixel", () => {
    const { scene, stats } = build([
      tree(0, 50),
      tree(1, 1_000),
      tree(2, 10_000),
    ]);

    const split = updateLatheCrownDetail(scene, lookingNorth);

    expect(drawn(scene, "crown-CONICAL")).toEqual([0]);
    expect(drawn(scene, "trunk-CONICAL")).toEqual([0]);
    expect(drawn(scene, "crown-coarse-CONICAL")).toEqual([1]);
    expect(drawn(scene, "trunk-coarse-CONICAL")).toEqual([1]);
    expect(split?.drawCalls).toBe(4);
    expect(split?.triangles).toBeLessThan(stats.triangles);
  });

  it("puts each crown where it was built, in whichever mesh draws it", () => {
    const { scene } = build([tree(0, 50, 20), tree(1, 1_000, -40)]);
    const builtAt = (index: number) => {
      const matrix = new THREE.Matrix4();
      mesh(scene, "crown-CONICAL").getMatrixAt(index, matrix);
      return matrix;
    };
    const near = builtAt(0);
    const far = builtAt(1);

    updateLatheCrownDetail(scene, lookingNorth);

    const matrix = new THREE.Matrix4();
    mesh(scene, "crown-CONICAL").getMatrixAt(0, matrix);
    expect(matrix.equals(near)).toBe(true);
    mesh(scene, "crown-coarse-CONICAL").getMatrixAt(0, matrix);
    expect(matrix.equals(far)).toBe(true);
  });

  it("keeps a crown behind the camera coarse, since its shadow can still fall into view", () => {
    const { scene } = build([tree(0, 50), tree(1, -50), tree(2, -10_000)]);

    updateLatheCrownDetail(scene, lookingNorth);

    expect(drawn(scene, "crown-CONICAL")).toEqual([0]);
    expect(drawn(scene, "crown-coarse-CONICAL")).toEqual([1, 2]);
  });

  it("gives a far crown its full shape again once the camera comes close", () => {
    const { scene } = build([tree(0, 50), tree(1, 1_000)]);
    updateLatheCrownDetail(scene, lookingNorth);

    updateLatheCrownDetail(
      scene,
      viewFrom([0, CROWN_MID, -900], [0, CROWN_MID, -901])
    );

    expect(drawn(scene, "crown-CONICAL")).toEqual([1]);
    expect(drawn(scene, "crown-coarse-CONICAL")).toEqual([0]);
  });

  it("reports null while every crown keeps the full shape it was built with", () => {
    const { scene } = build([tree(0, 50), tree(1, 60)]);

    expect(updateLatheCrownDetail(scene, lookingNorth)).toBeNull();
  });

  it("reports null when the split is the same as last time", () => {
    const { scene } = build([tree(0, 50), tree(1, 1_000)]);

    expect(updateLatheCrownDetail(scene, lookingNorth)).not.toBeNull();
    expect(updateLatheCrownDetail(scene, lookingNorth)).toBeNull();
  });

  it("reports null for a scene without lathe crowns", () => {
    expect(updateLatheCrownDetail(new THREE.Scene(), lookingNorth)).toBeNull();
  });
});

describe("recolorCrowns after a split", () => {
  const next: Record<number, string> = { 4: "#00ff00", 9: "#ffff00" };

  it("repaints the near and the far crowns in their own meshes", () => {
    const { scene } = build([
      tree(4, 50, 0, "#ff0000"),
      tree(9, 1_000, 0, "#0000ff"),
    ]);
    updateLatheCrownDetail(scene, lookingNorth);

    expect(recolorCrowns(scene, (index) => next[index] ?? null)).toBe(2);

    expect(colorAt(scene, "crown-CONICAL", 0)).toBe("#00ff00");
    expect(colorAt(scene, "crown-coarse-CONICAL", 0)).toBe("#ffff00");
  });

  it("keeps a far crown's new colour once it comes near", () => {
    const { scene } = build([
      tree(4, 50, 0, "#ff0000"),
      tree(9, 1_000, 0, "#0000ff"),
    ]);
    updateLatheCrownDetail(scene, lookingNorth);
    recolorCrowns(scene, (index) => next[index] ?? null);

    updateLatheCrownDetail(
      scene,
      viewFrom([0, CROWN_MID, -900], [0, CROWN_MID, -901])
    );

    expect(drawn(scene, "crown-CONICAL")).toEqual([9]);
    expect(colorAt(scene, "crown-CONICAL", 0)).toBe("#ffff00");
    expect(colorAt(scene, "crown-coarse-CONICAL", 0)).toBe("#00ff00");
  });
});
