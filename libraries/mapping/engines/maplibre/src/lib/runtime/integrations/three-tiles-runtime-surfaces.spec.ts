import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { createThreeTilesSurfaces } from "./three-tiles-runtime-surfaces";

type Point = readonly [number, number, number];
type Triangle = {
  points: readonly [Point, Point, Point];
  featureIds: readonly [number, number, number];
};

const box = (
  feature: number,
  [x, y, z]: Point,
  size = 1
): { roof: Triangle[]; wall: Triangle[] } => {
  const at = (cx: number, cy: number, cz: number): Point => [
    x + cx * size,
    y + cy * size,
    z + cz * size,
  ];
  const face = (a: Point, b: Point, c: Point): Triangle => ({
    points: [a, b, c],
    featureIds: [feature, feature, feature],
  });
  // Counter-clockwise seen from outside: every normal points out of the box.
  return {
    roof: [
      face(at(0, 0, 1), at(1, 0, 1), at(1, 1, 1)),
      face(at(0, 0, 1), at(1, 1, 1), at(0, 1, 1)),
    ],
    wall: [
      face(at(0, 0, 0), at(1, 1, 0), at(1, 0, 0)),
      face(at(0, 0, 0), at(0, 1, 0), at(1, 1, 0)),
      face(at(0, 0, 0), at(1, 0, 0), at(1, 0, 1)),
      face(at(0, 0, 0), at(1, 0, 1), at(0, 0, 1)),
      face(at(0, 1, 0), at(1, 1, 1), at(1, 1, 0)),
      face(at(0, 1, 0), at(0, 1, 1), at(1, 1, 1)),
      face(at(0, 0, 0), at(0, 0, 1), at(0, 1, 1)),
      face(at(0, 0, 0), at(0, 1, 1), at(0, 1, 0)),
      face(at(1, 0, 0), at(1, 1, 0), at(1, 1, 1)),
      face(at(1, 0, 0), at(1, 1, 1), at(1, 0, 1)),
    ],
  };
};

const reversed = (triangle: Triangle): Triangle => ({
  points: [triangle.points[0], triangle.points[2], triangle.points[1]],
  featureIds: [
    triangle.featureIds[0],
    triangle.featureIds[2],
    triangle.featureIds[1],
  ],
});

/** Shared corners become one vertex, as in the LoD2 tiles; otherwise every
 * triangle keeps three vertices of its own. */
const surfaceGeometry = (triangles: readonly Triangle[], shareCorners = false) => {
  const positions: number[] = [];
  const featureIds: number[] = [];
  const indices: number[] = [];
  const vertexByKey = new Map<string, number>();
  for (const triangle of triangles) {
    triangle.points.forEach((point, corner) => {
      const feature = triangle.featureIds[corner];
      const key = `${feature}|${point.join(",")}`;
      const shared = shareCorners ? vertexByKey.get(key) : undefined;
      if (shared !== undefined) {
        indices.push(shared);
        return;
      }
      const vertex = positions.length / 3;
      positions.push(...point);
      featureIds.push(feature);
      vertexByKey.set(key, vertex);
      indices.push(vertex);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute(
    "_feature_id_0",
    new THREE.Float32BufferAttribute(featureIds, 1)
  );
  geometry.setIndex(indices);
  return geometry;
};

const buildingTile = (
  roof: readonly Triangle[],
  wall: readonly Triangle[],
  shareCorners = false
) => {
  const roofMaterial = new THREE.MeshStandardMaterial({ name: "roof" });
  const wallMaterial = new THREE.MeshStandardMaterial({ name: "wall" });
  const roofMesh = new THREE.Mesh(
    surfaceGeometry(roof, shareCorners),
    roofMaterial
  );
  const wallMesh = new THREE.Mesh(
    surfaceGeometry(wall, shareCorners),
    wallMaterial
  );
  const root = new THREE.Group();
  root.add(new THREE.Group().add(roofMesh, wallMesh));
  return { root, roofMesh, wallMesh, roofMaterial, wallMaterial };
};

const createState = () => ({
  separatedSurfaceRenderSides: new Map<THREE.Material, THREE.Side>(),
  normalizedSeparatedSurfaceGeometries: new WeakSet<THREE.BufferGeometry>(),
});

const signedVolume = (meshes: readonly THREE.Mesh[], feature: number) => {
  let volume = 0;
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute("position");
    const featureId = mesh.geometry.getAttribute("_feature_id_0");
    const index = mesh.geometry.getIndex();
    if (!index) continue;
    for (let offset = 0; offset + 2 < index.count; offset += 3) {
      if (featureId.getX(index.getX(offset)) !== feature) continue;
      const [a, b, c] = [0, 1, 2].map((corner) =>
        new THREE.Vector3().fromBufferAttribute(
          position,
          index.getX(offset + corner)
        )
      );
      volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6;
    }
  }
  return volume;
};

/** The string-key version this file replaced, kept as the reference result. */
const normalizeWithStringKeys = (
  root: THREE.Object3D,
  state: ReturnType<typeof createState>
) => {
  const isSeparated = (material: THREE.Material) => {
    const name = material.name.trim().toLowerCase();
    return name === "roof" || name === "wall";
  };
  root.traverse((parent) => {
    const surfaceNames = new Set<string>();
    const parts: Array<{
      materials: THREE.Material[];
      geometry: THREE.BufferGeometry;
      position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      featureId: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      index: THREE.BufferAttribute;
    }> = [];
    for (const child of parent.children) {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) continue;
      const geometry = mesh.geometry;
      if (state.normalizedSeparatedSurfaceGeometries.has(geometry)) continue;
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const material of materials) {
        const name = material.name.trim().toLowerCase();
        if (name === "roof" || name === "wall") surfaceNames.add(name);
      }
      if (!materials.some(isSeparated)) continue;
      const position = geometry.getAttribute("position");
      const featureId = geometry.getAttribute("_feature_id_0");
      const index = geometry.getIndex();
      if (!index) continue;
      parts.push({ materials, geometry, position, featureId, index });
    }
    if (!surfaceNames.has("roof") || !surfaceNames.has("wall")) return;
    const coordinateKey = (
      position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
      vertex: number
    ) =>
      `${Math.round(position.getX(vertex) * 10_000)},${Math.round(
        position.getY(vertex) * 10_000
      )},${Math.round(position.getZ(vertex) * 10_000)}`;
    const triangles: Array<{
      part: number;
      offset: number;
      featureId: number;
      indices: [number, number, number];
      vertexKeys: [string, string, string];
    }> = [];
    parts.forEach(({ position, featureId, index }, part) => {
      for (let offset = 0; offset + 2 < index.count; offset += 3) {
        const first = index.getX(offset);
        const second = index.getX(offset + 1);
        const third = index.getX(offset + 2);
        const id = featureId.getX(first);
        if (featureId.getX(second) !== id || featureId.getX(third) !== id)
          continue;
        const vertexKeys: [string, string, string] = [
          coordinateKey(position, first),
          coordinateKey(position, second),
          coordinateKey(position, third),
        ];
        if (new Set(vertexKeys).size !== 3) continue;
        triangles.push({
          part,
          offset,
          featureId: id,
          indices: [first, second, third],
          vertexKeys,
        });
      }
    });
    const edges = new Map<string, Array<{ triangle: number; forward: boolean }>>();
    triangles.forEach((surface, triangle) => {
      for (const [from, to] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ]) {
        const first = surface.vertexKeys[from];
        const second = surface.vertexKeys[to];
        const forward = first < second;
        const key = `${surface.featureId}|${forward ? first : second}|${
          forward ? second : first
        }`;
        const references = edges.get(key) ?? [];
        references.push({ triangle, forward });
        edges.set(key, references);
      }
    });
    const adjacency = triangles.map(
      (): Array<{ triangle: number; invert: boolean }> => []
    );
    for (const references of edges.values()) {
      if (references.length !== 2) continue;
      const [first, second] = references;
      const invert = first.forward === second.forward;
      adjacency[first.triangle].push({ triangle: second.triangle, invert });
      adjacency[second.triangle].push({ triangle: first.triangle, invert });
    }
    const flips: Array<boolean | undefined> = triangles.map(() => undefined);
    const componentByTriangle = triangles.map(() => -1);
    const components: number[][] = [];
    const open = new Set<number>();
    for (let start = 0; start < triangles.length; start += 1) {
      if (flips[start] !== undefined) continue;
      const component = components.length;
      const members: number[] = [];
      const pending = [start];
      flips[start] = false;
      for (let triangle = pending.pop(); triangle !== undefined; triangle = pending.pop()) {
        members.push(triangle);
        componentByTriangle[triangle] = component;
        for (const neighbor of adjacency[triangle]) {
          const expected = flips[triangle] !== neighbor.invert;
          const current = flips[neighbor.triangle];
          if (current === undefined) {
            flips[neighbor.triangle] = expected;
            pending.push(neighbor.triangle);
          } else if (current !== expected) open.add(component);
        }
      }
      components.push(members);
    }
    for (const references of edges.values()) {
      if (references.length === 2) continue;
      for (const reference of references)
        open.add(componentByTriangle[reference.triangle]);
    }
    const volumes = components.map((members, component) => {
      const anchor = triangles[members[0]];
      const anchorPosition = parts[anchor.part].position;
      const ax0 = anchorPosition.getX(anchor.indices[0]);
      const ay0 = anchorPosition.getY(anchor.indices[0]);
      const az0 = anchorPosition.getZ(anchor.indices[0]);
      let volume = 0;
      for (const triangleIndex of members) {
        const triangle = triangles[triangleIndex];
        const position = parts[triangle.part].position;
        const [first, sourceSecond, sourceThird] = triangle.indices;
        const second = flips[triangleIndex] ? sourceThird : sourceSecond;
        const third = flips[triangleIndex] ? sourceSecond : sourceThird;
        const ax = position.getX(first) - ax0;
        const ay = position.getY(first) - ay0;
        const az = position.getZ(first) - az0;
        const bx = position.getX(second) - ax0;
        const by = position.getY(second) - ay0;
        const bz = position.getZ(second) - az0;
        const cx = position.getX(third) - ax0;
        const cy = position.getY(third) - ay0;
        const cz = position.getZ(third) - az0;
        volume +=
          (ax * (by * cz - bz * cy) +
            ay * (bz * cx - bx * cz) +
            az * (bx * cy - by * cx)) /
          6;
      }
      if (Math.abs(volume) <= 1e-6) open.add(component);
      return volume;
    });
    triangles.forEach((triangle, triangleIndex) => {
      const flip =
        flips[triangleIndex] !==
        volumes[componentByTriangle[triangleIndex]] < 0;
      if (!flip) return;
      const index = parts[triangle.part].index;
      const second = index.getX(triangle.offset + 1);
      index.setX(triangle.offset + 1, index.getX(triangle.offset + 2));
      index.setX(triangle.offset + 2, second);
    });
    for (const { geometry, materials } of parts) {
      geometry.computeVertexNormals();
      for (const material of materials)
        if (isSeparated(material))
          state.separatedSurfaceRenderSides.set(
            material,
            open.size === 0 ? THREE.FrontSide : THREE.DoubleSide
          );
      state.normalizedSeparatedSurfaceGeometries.add(geometry);
    }
  });
};

/** Several buildings in every state the check distinguishes. */
const mixedTile = (jitter: number, closedOnly: boolean) => {
  const roof: Triangle[] = [];
  const wall: Triangle[] = [];
  const add = (
    building: { roof: Triangle[]; wall: Triangle[] },
    flip: (index: number) => boolean,
    dropWall = -1
  ) => {
    building.roof.forEach((triangle, index) =>
      roof.push(flip(index) ? reversed(triangle) : triangle)
    );
    building.wall.forEach((triangle, index) => {
      if (index === dropWall) return;
      const moved: Triangle = {
        ...triangle,
        points: triangle.points.map(
          ([x, y, z]) => [x + jitter, y - jitter, z + jitter] as const
        ) as unknown as Triangle["points"],
      };
      wall.push(flip(index + 2) ? reversed(moved) : moved);
    });
  };
  add(box(0, [0.25, 0.5, 0]), () => false);
  add(box(1, [3.5, 0.25, 0], 2), () => true);
  add(box(2, [7.75, 1.5, 1], 1.5), (index) => index % 3 === 1);
  // Touches building 0 face to face, but is another building.
  add(box(3, [1.25, 0.5, 0]), (index) => index % 2 === 0);
  if (!closedOnly) {
    add(box(4, [12, 0, 0]), (index) => index % 4 === 0, 0);
    // A fin on one edge of building 2: three triangles share that edge.
    wall.push({
      points: [
        [7.75, 1.5, 1],
        [7.75, 1.5, 2.5],
        [6.5, 1.5, 1.75],
      ],
      featureIds: [2, 2, 2],
    });
    // Corners from two buildings: never part of a shell.
    wall.push({
      points: [
        [20, 0, 0],
        [21, 0, 0],
        [20, 1, 0],
      ],
      featureIds: [5, 5, 6],
    });
    // Two corners closer than the comparison step: a collapsed triangle.
    wall.push({
      points: [
        [22, 0, 0],
        [22.00001, 0, 0],
        [22, 1, 0],
      ],
      featureIds: [7, 7, 7],
    });
  }
  return { roof, wall };
};

const indexArray = (mesh: THREE.Mesh) =>
  Array.from(mesh.geometry.getIndex()?.array ?? []);
const normalArray = (mesh: THREE.Mesh) =>
  Array.from(mesh.geometry.getAttribute("normal").array);

describe("createThreeTilesSurfaces normalizeSeparatedBuildingSurfaces", () => {
  it.each([
    { jitter: 0, closedOnly: true, shareCorners: false },
    { jitter: 0, closedOnly: false, shareCorners: false },
    { jitter: 0.00002, closedOnly: false, shareCorners: true },
    { jitter: 0.00002, closedOnly: true, shareCorners: true },
  ])(
    "turns the same triangles as the string-key version (%o)",
    ({ jitter, closedOnly, shareCorners }) => {
      const { roof, wall } = mixedTile(jitter, closedOnly);
      const reference = buildingTile(roof, wall, shareCorners);
      const current = buildingTile(roof, wall, shareCorners);
      const referenceState = createState();
      const currentState = createState();

      normalizeWithStringKeys(reference.root, referenceState);
      createThreeTilesSurfaces(currentState).normalizeSeparatedBuildingSurfaces(
        current.root
      );

      expect(indexArray(current.roofMesh)).toEqual(
        indexArray(reference.roofMesh)
      );
      expect(indexArray(current.wallMesh)).toEqual(
        indexArray(reference.wallMesh)
      );
      expect(normalArray(current.roofMesh)).toEqual(
        normalArray(reference.roofMesh)
      );
      expect(normalArray(current.wallMesh)).toEqual(
        normalArray(reference.wallMesh)
      );
      expect(currentState.separatedSurfaceRenderSides.get(current.roofMaterial)).toBe(
        referenceState.separatedSurfaceRenderSides.get(reference.roofMaterial)
      );
      expect(currentState.separatedSurfaceRenderSides.get(current.wallMaterial)).toBe(
        referenceState.separatedSurfaceRenderSides.get(reference.wallMaterial)
      );
      expect(
        currentState.separatedSurfaceRenderSides.get(current.roofMaterial)
      ).toBe(closedOnly ? THREE.FrontSide : THREE.DoubleSide);
    }
  );

  it("turns an inside-out building so every face points outward", () => {
    const building = box(0, [0, 0, 0]);
    const tile = buildingTile(
      building.roof.map(reversed),
      building.wall.map(reversed),
      true
    );
    const state = createState();

    createThreeTilesSurfaces(state).normalizeSeparatedBuildingSurfaces(tile.root);

    expect(signedVolume([tile.roofMesh, tile.wallMesh], 0)).toBeCloseTo(1, 6);
    expect(state.separatedSurfaceRenderSides.get(tile.roofMaterial)).toBe(
      THREE.FrontSide
    );
  });

  it("draws both sides when a building in the tile is open", () => {
    const building = box(0, [0, 0, 0]);
    const tile = buildingTile(building.roof, building.wall.slice(1));
    const state = createState();

    createThreeTilesSurfaces(state).normalizeSeparatedBuildingSurfaces(tile.root);

    expect(state.separatedSurfaceRenderSides.get(tile.wallMaterial)).toBe(
      THREE.DoubleSide
    );
  });

  it("checks a geometry only once", () => {
    const building = box(0, [0, 0, 0]);
    const tile = buildingTile(building.roof, building.wall.map(reversed));
    const surfaces = createThreeTilesSurfaces(createState());
    surfaces.normalizeSeparatedBuildingSurfaces(tile.root);
    const checked = indexArray(tile.wallMesh);
    const index = tile.wallMesh.geometry.getIndex();
    const second = index?.getX(1) ?? 0;
    index?.setX(1, index.getX(2));
    index?.setX(2, second);

    surfaces.normalizeSeparatedBuildingSurfaces(tile.root);

    expect(indexArray(tile.wallMesh)).not.toEqual(checked);
  });
});
