import { MercatorCoordinate } from "maplibre-gl";
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Carma3dConfig, MappedFeature } from "../types";
import { CROWN_UNDERSIDE_SHADE, recolorCrowns } from "./crownColors";
import type { CrownDetailView } from "./crownDetail";
import { buildLoftMeshes, updateLoftCrownDetail } from "./LoftFactory";

// Crowns 6 m wide (outline radius 3), their middle 6.5 m above the ground.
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
const metresPerDegreeEast = (lat: number) =>
  METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180);

/** A tree `north` metres north and `east` metres east of the origin. */
const tree = (
  sourceIndex: number,
  north: number,
  east = 0,
  color = "#ff0000"
): MappedFeature => ({
  type: "CONICAL",
  lng: ORIGIN[0] + east / metresPerDegreeEast(ORIGIN[1]),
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
  const stats = buildLoftMeshes(
    features,
    scene,
    origin,
    origin.meterInMercatorCoordinateUnits(),
    config
  );
  return { scene, stats };
};

// A 90° view 1000 px high: a crown 6 m wide is 3000 / distance px wide, so
// merged up to 250 m, coarse up to 3 km, left out beyond.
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

const instanced = (scene: THREE.Scene, name: string): THREE.InstancedMesh =>
  scene.getObjectByName(name) as THREE.InstancedMesh;

/** The source features a coarse mesh draws, in instance order. */
const drawnCoarse = (scene: THREE.Scene, name: string): number[] => {
  const mesh = instanced(scene, name);
  expect(
    (mesh.userData["sourceIndices"] as number[]).length,
    `${name}: one source index per drawn instance`
  ).toBe(mesh.count);
  return mesh.userData["sourceIndices"] as number[];
};

interface Range {
  faceStart: number;
  faceEnd: number;
  sourceIndex: number;
}
interface VertexRange {
  vertexStart: number;
  vertexEnd: number;
  sourceIndex: number;
}

/** The source features a merged mesh draws, in order; empty when there is none. */
const drawnIn = (scene: THREE.Scene, name: string): number[] => {
  const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined;
  if (!mesh) return [];
  return (mesh.userData["faceRanges"] as Range[]).map((r) => r.sourceIndex);
};

/**
 * The source features drawn with their outline, packed ones first, then the
 * ones that came near since the last packing.
 */
const drawnMerged = (scene: THREE.Scene, name: string): number[] => [
  ...drawnIn(scene, name),
  ...drawnIn(scene, `${name}-added`),
];

const merged = (scene: THREE.Scene, name = "loft-crowns"): THREE.Mesh =>
  scene.getObjectByName(name) as THREE.Mesh;

const faceRangeOf = (mesh: THREE.Mesh, sourceIndex: number): Range =>
  (mesh.userData["faceRanges"] as Range[]).find(
    (r) => r.sourceIndex === sourceIndex
  )!;

/** A view looking north from `south` metres south of the origin. */
const northFrom = (south: number): CrownDetailView =>
  viewFrom([0, CROWN_MID, south], [0, CROWN_MID, south - 1]);

const coarseColor = (scene: THREE.Scene, index: number): string => {
  const color = new THREE.Color();
  instanced(scene, "crown-coarse-CONICAL").getColorAt(index, color);
  return `#${color.getHexString()}`;
};

/** The colour of a merged crown's side and of its underside centre. */
const mergedColors = (scene: THREE.Scene, sourceIndex: number) => {
  const mesh = scene.getObjectByName("loft-crowns") as THREE.Mesh;
  const colors = mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
  const range = (mesh.userData["vertexRanges"] as VertexRange[]).find(
    (r) => r.sourceIndex === sourceIndex
  )!;
  return {
    side: new THREE.Color().fromBufferAttribute(colors, range.vertexStart),
    underside: new THREE.Color().fromBufferAttribute(colors, range.vertexEnd - 1),
  };
};

const expectColor = (actual: THREE.Color, expected: THREE.Color) => {
  expect(actual.r).toBeCloseTo(expected.r, 5);
  expect(actual.g).toBeCloseTo(expected.g, 5);
  expect(actual.b).toBeCloseTo(expected.b, 5);
};

beforeEach(() => {
  // no lightness offset, so a crown shows its feature's colour as it is
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("buildLoftMeshes", () => {
  it("starts with every crown coarse, two draw calls per type", () => {
    const { scene, stats } = build([tree(3, 50), tree(7, 1_000)]);

    expect(scene.getObjectByName("loft-crowns")).toBeUndefined();
    expect(scene.getObjectByName("loft-trunks")).toBeUndefined();
    expect(drawnCoarse(scene, "crown-coarse-CONICAL")).toEqual([3, 7]);
    expect(drawnCoarse(scene, "trunk-coarse-CONICAL")).toEqual([3, 7]);
    expect(stats.treeCount).toBe(2);
    expect(stats.drawCalls).toBe(2);
  });

  it("stands a coarse crown in the middle of its outline, as wide as the outline", () => {
    // An outline of radius 4 whose middle is 2 m east of the tree's point.
    const offset = tree(0, 0);
    const mlng = metresPerDegreeEast(offset.lat);
    offset.ring = Array.from({ length: 8 }, (_, k) => {
      const a = (k / 8) * Math.PI * 2;
      return [
        offset.lng + (2 + 4 * Math.cos(a)) / mlng,
        offset.lat + (4 * Math.sin(a)) / METRES_PER_DEGREE,
      ];
    });
    const { scene } = build([offset]);

    const matrix = new THREE.Matrix4();
    instanced(scene, "crown-coarse-CONICAL").getMatrixAt(0, matrix);
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    matrix.decompose(position, new THREE.Quaternion(), scale);
    expect(position.x).toBeCloseTo(2, 1);
    expect(position.z).toBeCloseTo(0, 1);
    expect(scale.x).toBeCloseTo(4, 1);
    expect(scale.y).toBeCloseTo(10, 5);
  });
});

describe("updateLoftCrownDetail", () => {
  it("merges a near crown with its outline, draws a far one coarse and leaves out one narrower than a pixel", () => {
    const { scene, stats } = build([
      tree(10, 50),
      tree(11, 1_000),
      tree(12, 10_000),
    ]);

    const split = updateLoftCrownDetail(scene, lookingNorth);

    expect(drawnMerged(scene, "loft-crowns")).toEqual([10]);
    expect(drawnMerged(scene, "loft-trunks")).toEqual([10]);
    expect(drawnCoarse(scene, "crown-coarse-CONICAL")).toEqual([11]);
    expect(drawnCoarse(scene, "trunk-coarse-CONICAL")).toEqual([11]);
    expect(split?.drawCalls).toBe(4);
    // the merged crown alone has more faces than all three coarse ones
    expect(split?.triangles).toBeGreaterThan(stats.triangles);
  });

  it("keys a merged crown's faces and vertices by its source feature", () => {
    const { scene } = build([tree(40, 50, -10), tree(41, 60, 10)]);

    updateLoftCrownDetail(scene, lookingNorth);

    const crowns = scene.getObjectByName("loft-crowns") as THREE.Mesh;
    const faces = crowns.userData["faceRanges"] as Range[];
    expect(faces.map((r) => r.sourceIndex)).toEqual([40, 41]);
    expect(faces[0].faceStart).toBe(0);
    expect(faces[1].faceStart).toBe(faces[0].faceEnd);
    const map = crowns.userData["sourceIndexMap"] as Map<number, VertexRange[]>;
    expect([...map.keys()]).toEqual([40, 41]);
  });

  it("keeps a crown behind the camera coarse, since its shadow can still fall into view", () => {
    const { scene } = build([tree(0, 50), tree(1, -50), tree(2, -10_000)]);

    updateLoftCrownDetail(scene, lookingNorth);

    expect(drawnMerged(scene, "loft-crowns")).toEqual([0]);
    expect(drawnCoarse(scene, "crown-coarse-CONICAL")).toEqual([1, 2]);
  });

  it("merges a far crown once the camera comes close, and draws the near one coarse", () => {
    const { scene } = build([tree(0, 50), tree(1, 1_000)]);
    updateLoftCrownDetail(scene, lookingNorth);

    updateLoftCrownDetail(
      scene,
      viewFrom([0, CROWN_MID, -900], [0, CROWN_MID, -901])
    );

    expect(drawnMerged(scene, "loft-crowns")).toEqual([1]);
    expect(drawnCoarse(scene, "crown-coarse-CONICAL")).toEqual([0]);
  });

  it("takes the merged meshes out once no crown is near", () => {
    const { scene } = build([tree(0, 50)]);
    updateLoftCrownDetail(scene, lookingNorth);
    expect(drawnMerged(scene, "loft-crowns")).toEqual([0]);

    // 1 km away: 3 px wide
    const split = updateLoftCrownDetail(
      scene,
      viewFrom([0, CROWN_MID, 950], [0, CROWN_MID, 0])
    );

    expect(scene.getObjectByName("loft-crowns")).toBeUndefined();
    expect(scene.getObjectByName("loft-trunks")).toBeUndefined();
    expect(drawnCoarse(scene, "crown-coarse-CONICAL")).toEqual([0]);
    expect(split?.drawCalls).toBe(2);
  });

  it("reports null when the split is the same as last time", () => {
    const { scene } = build([tree(0, 50), tree(1, 1_000)]);

    expect(updateLoftCrownDetail(scene, lookingNorth)).not.toBeNull();
    expect(updateLoftCrownDetail(scene, lookingNorth)).toBeNull();
  });

  it("reports null while every crown stays coarse as built", () => {
    const { scene } = build([tree(0, 1_000), tree(1, 1_100)]);

    expect(updateLoftCrownDetail(scene, lookingNorth)).toBeNull();
  });

  it("reports null for a scene without loft crowns", () => {
    expect(updateLoftCrownDetail(new THREE.Scene(), lookingNorth)).toBeNull();
  });

  it("sets the merged meshes' bounds from the trees, around every vertex", () => {
    const { scene } = build([tree(0, 50, -10), tree(1, 80, 20), tree(2, 120)]);

    updateLoftCrownDetail(scene, lookingNorth);

    for (const name of ["loft-crowns", "loft-trunks"]) {
      const geometry = merged(scene, name).geometry;
      const sphere = geometry.boundingSphere;
      expect(sphere, `${name}: bounds set by the build`).not.toBeNull();
      const positions = geometry.getAttribute(
        "position"
      ) as THREE.BufferAttribute;
      const vertex = new THREE.Vector3();
      let outside = 0;
      for (let v = 0; v < positions.count; v++) {
        vertex.fromBufferAttribute(positions, v);
        if (sphere!.distanceToPoint(vertex) > 1e-3) outside++;
      }
      expect(outside, `${name}: vertices outside the bounds`).toBe(0);
      // not so loose that sorting by distance goes wrong
      const exact = new THREE.Sphere();
      new THREE.Box3().setFromBufferAttribute(positions).getBoundingSphere(exact);
      expect(sphere!.radius).toBeLessThan(exact.radius * 2);
    }
  });
});

// A crown 6 m wide is near up to 250 m: one at 260 m comes near after 20 m
// north, one at 240 m leaves after 20 m south.
describe("updateLoftCrownDetail on small moves", () => {
  it("draws a crown that comes near in a mesh of its own and leaves the packed ones as they are", () => {
    const { scene } = build([tree(0, 100), tree(1, 200), tree(2, 260)]);
    updateLoftCrownDetail(scene, northFrom(0));
    const packed = merged(scene);
    const positions = packed.geometry.getAttribute("position");

    updateLoftCrownDetail(scene, northFrom(-20));

    expect(merged(scene)).toBe(packed);
    expect(packed.geometry.getAttribute("position")).toBe(positions);
    expect(drawnIn(scene, "loft-crowns")).toEqual([0, 1]);
    expect(drawnIn(scene, "loft-crowns-added")).toEqual([2]);
    expect(drawnIn(scene, "loft-trunks-added")).toEqual([2]);
    expect(drawnCoarse(scene, "crown-coarse-CONICAL")).toEqual([]);
  });

  it("hides a crown that leaves in its place and shows it there again when it comes back", () => {
    const { scene } = build([tree(0, 100), tree(1, 150), tree(2, 240)]);
    updateLoftCrownDetail(scene, northFrom(0));
    const packed = merged(scene);
    const slot = faceRangeOf(packed, 2);
    const indices = Array.from(packed.geometry.index!.array);

    updateLoftCrownDetail(scene, northFrom(20));

    expect(merged(scene)).toBe(packed);
    expect(drawnMerged(scene, "loft-crowns")).toEqual([0, 1]);
    expect(drawnMerged(scene, "loft-trunks")).toEqual([0, 1]);
    expect(drawnCoarse(scene, "crown-coarse-CONICAL")).toEqual([2]);
    const hidden = packed.geometry.index!.array.subarray(
      slot.faceStart * 3,
      slot.faceEnd * 3
    );
    expect(new Set(hidden).size, "every triangle of the slot collapsed").toBe(1);
    expect(
      (packed.userData["sourceIndexMap"] as Map<number, unknown>).has(2)
    ).toBe(false);

    updateLoftCrownDetail(scene, northFrom(0));

    expect(merged(scene)).toBe(packed);
    expect(drawnMerged(scene, "loft-crowns")).toEqual([0, 1, 2]);
    expect(faceRangeOf(packed, 2)).toEqual(slot);
    expect(Array.from(packed.geometry.index!.array)).toEqual(indices);
    expect(scene.getObjectByName("loft-crowns-added")).toBeUndefined();
  });

  it("uploads only the triangles of a crown that leaves", () => {
    const { scene } = build([tree(0, 100), tree(1, 150), tree(2, 240)]);
    updateLoftCrownDetail(scene, northFrom(0));
    const index = merged(scene).geometry.index!;
    const slot = faceRangeOf(merged(scene), 2);
    expect(index.updateRanges).toEqual([]);

    updateLoftCrownDetail(scene, northFrom(20));

    expect(index.updateRanges).toEqual([
      { start: slot.faceStart * 3, count: (slot.faceEnd - slot.faceStart) * 3 },
    ]);
    expect(
      (merged(scene).geometry.getAttribute("position") as THREE.BufferAttribute)
        .updateRanges
    ).toEqual(
      []
    );
  });

  it("packs every near crown into one mesh again once more than half of the packed ones left", () => {
    const { scene } = build([
      tree(0, 100),
      tree(1, 240),
      tree(2, 240, 2),
      tree(3, 240, -2),
    ]);
    updateLoftCrownDetail(scene, northFrom(0));
    const packed = merged(scene);

    updateLoftCrownDetail(scene, northFrom(20));

    expect(merged(scene)).not.toBe(packed);
    expect(drawnIn(scene, "loft-crowns")).toEqual([0]);
    expect(scene.getObjectByName("loft-crowns-added")).toBeUndefined();
  });

  it("packs every near crown into one mesh again once many came near at once", () => {
    // 300 crowns 320 m from the first view, 220 m from the second
    const many = Array.from({ length: 300 }, (_, k) => tree(k + 1, 120));
    const { scene } = build([tree(0, -20), ...many]);
    updateLoftCrownDetail(scene, northFrom(200));
    expect(drawnMerged(scene, "loft-crowns")).toEqual([0]);

    updateLoftCrownDetail(scene, northFrom(100));

    expect(drawnIn(scene, "loft-crowns")).toHaveLength(301);
    expect(scene.getObjectByName("loft-crowns-added")).toBeUndefined();
    expect(scene.getObjectByName("loft-trunks-added")).toBeUndefined();
  });

  it("counts only the triangles it draws", () => {
    const { scene } = build([tree(0, 100), tree(1, 150), tree(2, 240)]);
    const all = updateLoftCrownDetail(scene, northFrom(0))!;
    const slot = faceRangeOf(merged(scene), 2);
    const trunkSlot = faceRangeOf(merged(scene, "loft-trunks"), 2);

    const split = updateLoftCrownDetail(scene, northFrom(20))!;

    const coarse = instanced(scene, "crown-coarse-CONICAL");
    const coarseTrunk = instanced(scene, "trunk-coarse-CONICAL");
    const coarseFaces =
      (coarse.geometry.index?.count ?? coarse.geometry.attributes.position.count) / 3 +
      (coarseTrunk.geometry.index?.count ??
        coarseTrunk.geometry.attributes.position.count) /
        3;
    expect(split.triangles).toBe(
      all.triangles -
        (slot.faceEnd - slot.faceStart) -
        (trunkSlot.faceEnd - trunkSlot.faceStart) +
        coarseFaces
    );
  });
});

describe("recolorCrowns after a loft split", () => {
  const next: Record<number, string> = { 4: "#00ff00", 9: "#ffff00" };

  it("repaints the merged crown's vertices, its underside darker, and the coarse crowns", () => {
    const { scene } = build([
      tree(4, 50, 0, "#ff0000"),
      tree(9, 1_000, 0, "#0000ff"),
    ]);
    updateLoftCrownDetail(scene, lookingNorth);

    expect(recolorCrowns(scene, (index) => next[index] ?? null)).toBe(2);

    const { side, underside } = mergedColors(scene, 4);
    expectColor(side, new THREE.Color("#00ff00"));
    expectColor(
      underside,
      new THREE.Color("#00ff00").multiplyScalar(CROWN_UNDERSIDE_SHADE)
    );
    expect(coarseColor(scene, 0)).toBe("#ffff00");
    const crowns = scene.getObjectByName("loft-crowns") as THREE.Mesh;
    expect(Array.from(crowns.userData["originalColors"] as Float32Array)).toEqual(
      Array.from(crowns.geometry.getAttribute("color").array)
    );
  });

  it("keeps a far crown's new colour once it comes near", () => {
    const { scene } = build([
      tree(4, 50, 0, "#ff0000"),
      tree(9, 1_000, 0, "#0000ff"),
    ]);
    updateLoftCrownDetail(scene, lookingNorth);
    recolorCrowns(scene, (index) => next[index] ?? null);

    updateLoftCrownDetail(
      scene,
      viewFrom([0, CROWN_MID, -900], [0, CROWN_MID, -901])
    );

    expect(drawnMerged(scene, "loft-crowns")).toEqual([9]);
    expectColor(mergedColors(scene, 9).side, new THREE.Color("#ffff00"));
    expect(coarseColor(scene, 0)).toBe("#00ff00");
  });

  it("shows a crown that comes back to its place in the colour it got while away", () => {
    const { scene } = build([
      tree(0, 100, 0, "#ff0000"),
      tree(1, 150, 0, "#ff0000"),
      tree(9, 240, 0, "#0000ff"),
    ]);
    updateLoftCrownDetail(scene, northFrom(0));
    updateLoftCrownDetail(scene, northFrom(20));
    recolorCrowns(scene, (index) => next[index] ?? null);

    updateLoftCrownDetail(scene, northFrom(0));

    expect(drawnIn(scene, "loft-crowns")).toEqual([0, 1, 9]);
    const { side, underside } = mergedColors(scene, 9);
    expectColor(side, new THREE.Color("#ffff00"));
    expectColor(
      underside,
      new THREE.Color("#ffff00").multiplyScalar(CROWN_UNDERSIDE_SHADE)
    );
  });

  it("shows a crown that comes back in its own colour, not one painted on it before it left", () => {
    const { scene } = build([
      tree(0, 100, 0, "#ff0000"),
      tree(1, 150, 0, "#ff0000"),
      tree(9, 240, 0, "#0000ff"),
    ]);
    updateLoftCrownDetail(scene, northFrom(0));
    // what a highlight leaves behind when the split drops it unrestored
    for (const name of ["loft-crowns", "loft-trunks"]) {
      const mesh = merged(scene, name);
      const range = (mesh.userData["vertexRanges"] as VertexRange[]).find(
        (r) => r.sourceIndex === 9
      )!;
      const colors = mesh.geometry.getAttribute("color").array as Float32Array;
      colors.fill(1, range.vertexStart * 3, range.vertexEnd * 3);
    }
    updateLoftCrownDetail(scene, northFrom(20));

    updateLoftCrownDetail(scene, northFrom(0));

    expectColor(mergedColors(scene, 9).side, new THREE.Color("#0000ff"));
    const trunks = merged(scene, "loft-trunks");
    const range = (trunks.userData["vertexRanges"] as VertexRange[]).find(
      (r) => r.sourceIndex === 9
    )!;
    const trunk = new THREE.Color().fromBufferAttribute(
      trunks.geometry.getAttribute("color") as THREE.BufferAttribute,
      range.vertexStart
    );
    expect(trunk.getHexString()).not.toBe("ffffff");
    expect(
      Array.from(merged(scene).userData["originalColors"] as Float32Array)
    ).toEqual(Array.from(merged(scene).geometry.getAttribute("color").array));
  });
});
