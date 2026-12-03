import * as THREE from "three";

import type {
  ThreeTilesRuntimeServices,
  ThreeTilesRuntimeState,
} from "./three-tiles-runtime-context";

type SurfacePart = {
  materials: THREE.Material[];
  geometry: THREE.BufferGeometry;
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  featureId: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  index: THREE.BufferAttribute;
};

/** Positions are compared on a 1/10 000 grid of the tile's units. */
const CORNER_PRECISION = 10_000;
const EMPTY_SLOT = -1;
const HASH_SEED = 0x811c9dc5;
const TWO_TO_THE_32 = 4_294_967_296;

/**
 * Open-addressing table whose slots hold dense ids (-1 when free). Twice as
 * many slots as entries keeps the linear probes short and guarantees a free
 * slot.
 */
const createSlotTable = (entries: number) => {
  let size = 1;
  while (size < entries * 2) size *= 2;
  return { mask: size - 1, slots: new Int32Array(size).fill(EMPTY_SLOT) };
};

/** Mixes an integer-valued number into a hash, low and high 32-bit word. */
const mixHash = (hash: number, value: number) => {
  let mixed = Math.imul(hash ^ (value | 0), 0x9e3779b1);
  mixed ^= mixed >>> 15;
  mixed = Math.imul(mixed ^ Math.floor(value / TWO_TO_THE_32), 0x85ebca77);
  return mixed ^ (mixed >>> 13);
};

/**
 * Gives every vertex a corner id: vertices of one feature whose positions
 * round to the same grid point share it. Ids are dense, in vertex order.
 */
const weldCorners = (parts: readonly SurfacePart[]) => {
  let vertexCount = 0;
  for (const { position } of parts) vertexCount += position.count;
  const table = createSlotTable(vertexCount);
  // Feature id, x, y, z per corner. Rounded coordinates can exceed 32 bits.
  const keys = new Float64Array(vertexCount * 4);
  let cornerCount = 0;
  const cornersByPart = parts.map(({ position, featureId }) => {
    const corners = new Int32Array(position.count);
    for (let vertex = 0; vertex < position.count; vertex += 1) {
      const feature = featureId.getX(vertex);
      const x = Math.round(position.getX(vertex) * CORNER_PRECISION);
      const y = Math.round(position.getY(vertex) * CORNER_PRECISION);
      const z = Math.round(position.getZ(vertex) * CORNER_PRECISION);
      let slot =
        mixHash(mixHash(mixHash(mixHash(HASH_SEED, feature), x), y), z) &
        table.mask;
      for (;;) {
        const corner = table.slots[slot];
        if (corner === EMPTY_SLOT) {
          table.slots[slot] = cornerCount;
          const key = cornerCount * 4;
          keys[key] = feature;
          keys[key + 1] = x;
          keys[key + 2] = y;
          keys[key + 3] = z;
          corners[vertex] = cornerCount;
          cornerCount += 1;
          break;
        }
        const key = corner * 4;
        if (
          keys[key] === feature &&
          keys[key + 1] === x &&
          keys[key + 2] === y &&
          keys[key + 3] === z
        ) {
          corners[vertex] = corner;
          break;
        }
        slot = (slot + 1) & table.mask;
      }
    }
    return corners;
  });
  return { cornersByPart, cornerCount };
};

/**
 * Triangles whose three vertices belong to one feature and lie on three
 * distinct corners, in part and index order. Per triangle: its part, the
 * offset of its first index, and three vertex and three corner ids.
 */
const collectTriangles = (
  parts: readonly SurfacePart[],
  cornersByPart: readonly Int32Array[]
) => {
  let capacity = 0;
  for (const { index } of parts) capacity += Math.floor(index.count / 3);
  const part = new Int32Array(capacity);
  const offset = new Int32Array(capacity);
  const vertices = new Int32Array(capacity * 3);
  const corners = new Int32Array(capacity * 3);
  let count = 0;
  for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
    const { featureId, index } = parts[partIndex];
    const partCorners = cornersByPart[partIndex];
    const indices = index.array;
    for (let first = 0; first + 2 < index.count; first += 3) {
      const a = indices[first];
      const b = indices[first + 1];
      const c = indices[first + 2];
      const feature = featureId.getX(a);
      if (featureId.getX(b) !== feature || featureId.getX(c) !== feature) {
        continue;
      }
      const cornerA = partCorners[a];
      const cornerB = partCorners[b];
      const cornerC = partCorners[c];
      if (cornerA === cornerB || cornerB === cornerC || cornerA === cornerC) {
        continue;
      }
      part[count] = partIndex;
      offset[count] = first;
      vertices[count * 3] = a;
      vertices[count * 3 + 1] = b;
      vertices[count * 3 + 2] = c;
      corners[count * 3] = cornerA;
      corners[count * 3 + 1] = cornerB;
      corners[count * 3 + 2] = cornerC;
      count += 1;
    }
  }
  return { count, part, offset, vertices, corners };
};

/**
 * Edges between corners. Ids are dense in first-seen order, visiting the
 * sides (0,1), (1,2), (2,0) of each triangle in turn. A reference is
 * `triangle * 2 + 1` when the side runs from the lower to the higher corner
 * id, `triangle * 2` otherwise. Only the first two references are kept: an
 * edge with any other count makes the tile open either way.
 */
const collectEdges = (
  triangles: ReturnType<typeof collectTriangles>,
  cornerCount: number
) => {
  const sideCount = triangles.count * 3;
  const table = createSlotTable(sideCount);
  const keys = new Float64Array(sideCount);
  const referenceCounts = new Int32Array(sideCount);
  const firstReferences = new Int32Array(sideCount);
  const secondReferences = new Int32Array(sideCount);
  let count = 0;
  for (let triangle = 0; triangle < triangles.count; triangle += 1) {
    for (let side = 0; side < 3; side += 1) {
      const from = triangles.corners[triangle * 3 + side];
      const to = triangles.corners[triangle * 3 + ((side + 1) % 3)];
      const forward = from < to;
      const key = forward ? from * cornerCount + to : to * cornerCount + from;
      let slot = mixHash(mixHash(HASH_SEED, key), 0) & table.mask;
      let edge = table.slots[slot];
      while (edge !== EMPTY_SLOT && keys[edge] !== key) {
        slot = (slot + 1) & table.mask;
        edge = table.slots[slot];
      }
      if (edge === EMPTY_SLOT) {
        edge = count;
        count += 1;
        table.slots[slot] = edge;
        keys[edge] = key;
      }
      const reference = triangle * 2 + (forward ? 1 : 0);
      const seen = referenceCounts[edge];
      referenceCounts[edge] = seen + 1;
      if (seen === 0) firstReferences[edge] = reference;
      else if (seen === 1) secondReferences[edge] = reference;
    }
  }
  return { count, referenceCounts, firstReferences, secondReferences };
};

/** surfaces responsibility of the shared 3D Tiles runtime. */
export function createThreeTilesSurfaces(
  runtimeState: Pick<
    ThreeTilesRuntimeState,
    "separatedSurfaceRenderSides" | "normalizedSeparatedSurfaceGeometries"
  >
) {
  const isSeparatedBuildingSurface: ThreeTilesRuntimeServices["isSeparatedBuildingSurface"] =
    (material: THREE.Material) => {
      const surfaceName = material.name.trim().toLowerCase();
      return surfaceName === "roof" || surfaceName === "wall";
    };

  const isRenderedBuildingSurface: ThreeTilesRuntimeServices["isRenderedBuildingSurface"] =
    (material: THREE.Material) => {
      const sourceName = material.name.trim().toLowerCase().split(" · ", 1)[0];
      return sourceName === "roof" || sourceName === "wall";
    };

  const resolveRenderSide: ThreeTilesRuntimeServices["resolveRenderSide"] = (
    material: THREE.Material
  ) =>
    runtimeState.separatedSurfaceRenderSides.get(material) ?? THREE.FrontSide;

  const asMaterialArray: ThreeTilesRuntimeServices["asMaterialArray"] = (
    material: THREE.Material | THREE.Material[]
  ): THREE.Material[] => (Array.isArray(material) ? material : [material]);

  const normalizeSeparatedBuildingSurfaces: ThreeTilesRuntimeServices["normalizeSeparatedBuildingSurfaces"] =
    (root: THREE.Object3D) => {
      root.traverse((parent) => {
        const surfaceNames = new Set<string>();
        const parts: SurfacePart[] = [];

        for (const child of parent.children) {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) continue;
          const geometry = mesh.geometry as THREE.BufferGeometry;
          if (runtimeState.normalizedSeparatedSurfaceGeometries.has(geometry))
            continue;
          const materials = asMaterialArray(mesh.material);
          for (const material of materials) {
            const name = material.name.trim().toLowerCase();
            if (name === "roof" || name === "wall") surfaceNames.add(name);
          }
          if (!materials.some(isSeparatedBuildingSurface)) continue;
          const position = geometry.getAttribute("position");
          const featureId = geometry.getAttribute("_feature_id_0");
          const index = geometry.getIndex();
          if (!position || !featureId || !index) continue;
          parts.push({ materials, geometry, position, featureId, index });
        }
        if (!surfaceNames.has("roof") || !surfaceNames.has("wall")) return;

        const { cornersByPart, cornerCount } = weldCorners(parts);
        const triangles = collectTriangles(parts, cornersByPart);
        const edges = collectEdges(triangles, cornerCount);

        // Open: an edge without exactly two triangles, a shell whose
        // triangles cannot all face one way, or a shell without volume.
        let isClosed = true;

        // Per triangle: neighbor, then 1 when the shared edge runs the same
        // way in both, so one of the two has to be turned.
        const adjacency = Array.from(
          { length: triangles.count },
          (): number[] => []
        );
        for (let edge = 0; edge < edges.count; edge += 1) {
          if (edges.referenceCounts[edge] !== 2) {
            isClosed = false;
            continue;
          }
          const first = edges.firstReferences[edge];
          const second = edges.secondReferences[edge];
          const invert = (first & 1) === (second & 1) ? 1 : 0;
          adjacency[first >> 1].push(second >> 1, invert);
          adjacency[second >> 1].push(first >> 1, invert);
        }

        // -1 not reached yet, 0 kept, 1 turned relative to the start
        // triangle of its component.
        const triangleFlips = new Int8Array(triangles.count).fill(-1);
        const componentByTriangle = new Int32Array(triangles.count).fill(-1);
        const components: number[][] = [];
        for (let start = 0; start < triangles.count; start += 1) {
          if (triangleFlips[start] !== -1) continue;
          const component = components.length;
          const members: number[] = [];
          const pending = [start];
          triangleFlips[start] = 0;
          for (
            let triangle = pending.pop();
            triangle !== undefined;
            triangle = pending.pop()
          ) {
            members.push(triangle);
            componentByTriangle[triangle] = component;
            const neighbors = adjacency[triangle];
            for (let entry = 0; entry < neighbors.length; entry += 2) {
              const neighbor = neighbors[entry];
              const expected =
                triangleFlips[triangle] !== neighbors[entry + 1] ? 1 : 0;
              const current = triangleFlips[neighbor];
              if (current === -1) {
                triangleFlips[neighbor] = expected;
                pending.push(neighbor);
              } else if (current !== expected) {
                isClosed = false;
              }
            }
          }
          components.push(members);
        }

        const componentVolumes = new Float64Array(components.length);
        for (let component = 0; component < components.length; component += 1) {
          const members = components[component];
          const anchorTriangle = members[0];
          const anchorPosition = parts[triangles.part[anchorTriangle]].position;
          const anchorVertex = triangles.vertices[anchorTriangle * 3];
          const anchorX = anchorPosition.getX(anchorVertex);
          const anchorY = anchorPosition.getY(anchorVertex);
          const anchorZ = anchorPosition.getZ(anchorVertex);
          let volume = 0;
          for (const triangle of members) {
            const position = parts[triangles.part[triangle]].position;
            const vertex = triangle * 3;
            const flipped = triangleFlips[triangle] === 1;
            const first = triangles.vertices[vertex];
            const second = triangles.vertices[vertex + (flipped ? 2 : 1)];
            const third = triangles.vertices[vertex + (flipped ? 1 : 2)];
            const ax = position.getX(first) - anchorX;
            const ay = position.getY(first) - anchorY;
            const az = position.getZ(first) - anchorZ;
            const bx = position.getX(second) - anchorX;
            const by = position.getY(second) - anchorY;
            const bz = position.getZ(second) - anchorZ;
            const cx = position.getX(third) - anchorX;
            const cy = position.getY(third) - anchorY;
            const cz = position.getZ(third) - anchorZ;
            volume +=
              (ax * (by * cz - bz * cy) +
                ay * (bz * cx - bx * cz) +
                az * (bx * cy - by * cx)) /
              6;
          }
          componentVolumes[component] = volume;
          if (Math.abs(volume) <= 1e-6) isClosed = false;
        }

        for (let triangle = 0; triangle < triangles.count; triangle += 1) {
          const flip =
            (triangleFlips[triangle] === 1) !==
            (componentVolumes[componentByTriangle[triangle]] < 0);
          if (!flip) continue;
          const index = parts[triangles.part[triangle]].index;
          const offset = triangles.offset[triangle];
          const second = index.getX(offset + 1);
          index.setX(offset + 1, index.getX(offset + 2));
          index.setX(offset + 2, second);
        }

        for (const { geometry, index, materials } of parts) {
          index.needsUpdate = true;
          geometry.computeVertexNormals();
          for (const material of materials) {
            if (!isSeparatedBuildingSurface(material)) continue;
            runtimeState.separatedSurfaceRenderSides.set(
              material,
              isClosed ? THREE.FrontSide : THREE.DoubleSide
            );
          }
          runtimeState.normalizedSeparatedSurfaceGeometries.add(geometry);
        }
      });
    };
  return {
    isSeparatedBuildingSurface,
    isRenderedBuildingSurface,
    resolveRenderSide,
    asMaterialArray,
    normalizeSeparatedBuildingSurfaces,
  };
}
