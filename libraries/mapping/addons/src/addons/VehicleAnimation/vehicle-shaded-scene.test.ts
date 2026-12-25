import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { bakeMembers } from "./vehicle-shaded-scene";

const beam = (color: string, at: [number, number, number], size = 1) => {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color }),
    1
  );
  mesh.setMatrixAt(
    0,
    new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.PI / 2
      ),
      new THREE.Vector3(size, 1, 1)
    )
  );
  return mesh;
};

describe("bakeMembers", () => {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });

  it("puts every member where its instance stood", () => {
    const [mesh, ...rest] = bakeMembers(
      [beam("#ff0000", [10, 5, 20], 8), beam("#00ff00", [12, 5, 20])],
      material
    );
    expect(rest).toHaveLength(0);
    expect(mesh).not.toBeInstanceOf(THREE.InstancedMesh);
    // 8 m along x, turned by a quarter: it reaches 4 m to either side in z
    const { min, max } = mesh.geometry.boundingBox!;
    expect(min.toArray().map((v) => +v.toFixed(3))).toEqual([9.5, 4.5, 16]);
    expect(max.toArray().map((v) => +v.toFixed(3))).toEqual([12.5, 5.5, 24]);
    const colors = mesh.geometry.getAttribute("color");
    expect([colors.getX(0), colors.getY(0)]).toEqual([1, 0]);
    expect([colors.getX(8), colors.getY(8)]).toEqual([0, 1]);
  });

  it("turns every face outwards", () => {
    const [mesh] = bakeMembers([beam("#ffffff", [3, 4, 5], 6)], material);
    const position = mesh.geometry.getAttribute("position");
    const index = mesh.geometry.getIndex()!;
    const centre = new THREE.Vector3(3, 4, 5);
    const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
    const face = new THREE.Triangle(a, b, c);
    const normal = new THREE.Vector3();
    const middle = new THREE.Vector3();
    expect(index.count).toBe(36);
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1));
      c.fromBufferAttribute(position, index.getX(i + 2));
      face.getNormal(normal);
      face.getMidpoint(middle).sub(centre);
      expect(normal.dot(middle)).toBeGreaterThan(0);
    }
  });

  it("keeps the normals at length one on a stretched member", () => {
    const [mesh] = bakeMembers([beam("#ffffff", [0, 0, 0], 50)], material);
    const normals = mesh.geometry.getAttribute("normal");
    const normal = new THREE.Vector3();
    for (let i = 0; i < normals.count; i++) {
      expect(normal.fromBufferAttribute(normals, i).length()).toBeCloseTo(1, 1);
    }
  });

  it("splits members that stand far apart, so each part can be culled", () => {
    expect(
      bakeMembers(
        [beam("#ffffff", [0, 0, 0]), beam("#ffffff", [5000, 0, 0])],
        material
      )
    ).toHaveLength(2);
  });
});
