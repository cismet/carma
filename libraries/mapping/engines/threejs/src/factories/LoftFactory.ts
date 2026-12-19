import { MercatorCoordinate } from "maplibre-gl";
import * as THREE from "three";

import { getProfile } from "../profileRegistry";
import type { Carma3dConfig, MappedFeature, FactoryStats } from "../types";
import {
  CROWN_UNDERSIDE_SHADE,
  randomCrownLightness,
  rememberCrownColors,
} from "./crownColors";
import {
  type CrownDetailView,
  type CrownSplit,
  sameCrownSplit,
  splitCrownsByWidth,
} from "./crownDetail";
import { buildCoarseTreeShapes } from "./LatheFactory";
// ─────────────────────────────────────────────────────────────
//  Merged loft mode: the near crowns -> one crown mesh + one trunk mesh
//  (plus a small pair for crowns that came near since the last packing),
//  the far ones as coarse round stand-ins, one InstancedMesh pair per type
// ─────────────────────────────────────────────────────────────

const CIRCLE_SEGMENTS = 12;
const DEG_TO_M_LAT = 111320;
const TSEG = 8; // trunk polygon segments

function degToMLng(lat: number): number {
  return 111320 * Math.cos((lat * Math.PI) / 180);
}

function makeCircleRing(
  lng: number,
  lat: number,
  radiusMeters: number
): number[][] {
  const mlng = degToMLng(lat);
  const ring: number[][] = [];
  for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
    const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
    ring.push([
      lng + (Math.cos(a) * radiusMeters) / mlng,
      lat + (Math.sin(a) * radiusMeters) / DEG_TO_M_LAT,
    ]);
  }
  return ring;
}

/** Maps a contiguous range of triangle indices to a source feature. */
export interface FaceRange {
  faceStart: number;
  faceEnd: number;
  sourceIndex: number;
}

/** Maps a contiguous range of vertices to a source feature (for fast highlight). */
export interface VertexRange {
  vertexStart: number;
  vertexEnd: number;
  sourceIndex: number;
}

/** The coarse stand-ins of one crown type. */
interface CoarseTrees {
  crown: THREE.InstancedMesh;
  trunk: THREE.InstancedMesh;
}

/** Vertices and index entries of one merged trunk. */
const TRUNK_VERTICES = TSEG * 2 + 2;
const TRUNK_INDICES = TSEG * 12;

/**
 * Crowns that came near since the near crowns were last packed get a merged
 * mesh of their own, built anew whenever that set changes. Past this many, or
 * this share of the packed crowns, every near crown is packed anew.
 */
const ADDED_BEFORE_REPACK = 256;
const ADDED_SHARE_BEFORE_REPACK = 0.05;
/** Past this share of hidden places, every near crown is packed anew. */
const HIDDEN_SHARE_BEFORE_REPACK = 0.5;

/**
 * Near crowns merged with their outline into one crown and one trunk mesh,
 * every crown in a place of its own. A crown that leaves is hidden in its
 * place, its triangles collapsed; one that comes back is shown there again.
 * Only the changed places go to the graphics card.
 */
interface MergedCrowns {
  crownMesh: THREE.Mesh;
  trunkMesh: THREE.Mesh;
  /** the crown in each place, as index into `LoftCrowns.trees` */
  crowns: Int32Array;
  /** crown index -> place */
  slotOf: Map<number, number>;
  /** each place's first crown vertex, and the end after the last place */
  vertexStarts: Uint32Array;
  /** each place's first crown index entry, and the end after the last place */
  indexStarts: Uint32Array;
  /** 1 where the place's crown is drawn */
  shown: Uint8Array;
  /** the triangles of the shown places, crowns and trunks */
  shownTriangles: number;
  /** per place, as built; the meshes' userData lists the shown ones */
  crownFaceRanges: FaceRange[];
  trunkFaceRanges: FaceRange[];
  crownVertexRanges: VertexRange[];
  trunkVertexRanges: VertexRange[];
}

/**
 * The loft crowns of one scene. The arrays hold every crown in build order;
 * the near ones are merged with their outline into `packed` and `added`, the
 * far ones drawn by the coarse meshes of their type, see
 * `updateLoftCrownDetail`.
 */
interface LoftCrowns extends CrownSplit {
  scene: THREE.Object3D;
  /** every crown with its ring, in build order */
  trees: MappedFeature[];
  originMerc: MercatorCoordinate;
  mScale: number;
  config: Carma3dConfig;
  numSlices: number;
  count: number;
  /** crown centre (scene-local metres) and horizontal radius, four per crown */
  spheres: Float32Array;
  /** the coarse stand-in's matrix, 16 per crown */
  coarseMatrices: Float32Array;
  /** crown colour with its lightness offset, rgb per crown */
  crownColors: Float32Array;
  trunkColors: Float32Array;
  sourceIndices: number[];
  coarse: Map<string, CoarseTrees>;
  /** the near crowns as of the last packing, those still near shown */
  packed: MergedCrowns | null;
  /** near crowns without a place in `packed`, in near order */
  added: MergedCrowns | null;
  /** carries the colour record; the merged meshes come and go */
  anchor: THREE.Object3D;
}

const crownsByScene = new WeakMap<THREE.Object3D, LoftCrowns>();

/** Index entries of a merged crown with `nR` ring points. */
const crownIndexCount = (nR: number, numSlices: number): number =>
  (numSlices - 1) * nR * 6 + nR * 6;

/**
 * Writes a merged crown's triangles: sides, tip fan, underside fan. Its
 * vertices start at `cvBase`: the slices, then the tip, then the underside
 * centre.
 */
const writeCrownIndices = (
  cI: Uint32Array,
  start: number,
  cvBase: number,
  nR: number,
  numSlices: number
) => {
  let ci = start;
  for (let s = 0; s < numSlices - 1; s++) {
    for (let r = 0; r < nR; r++) {
      const rn = (r + 1) % nR;
      const a = cvBase + s * nR + r;
      const b = cvBase + s * nR + rn;
      const c = cvBase + (s + 1) * nR + r;
      const d = cvBase + (s + 1) * nR + rn;
      cI[ci++] = a;
      cI[ci++] = b;
      cI[ci++] = c;
      cI[ci++] = b;
      cI[ci++] = d;
      cI[ci++] = c;
    }
  }
  const tipI = cvBase + numSlices * nR;
  const btmI = tipI + 1;
  const topBase = cvBase + (numSlices - 1) * nR;
  for (let r = 0; r < nR; r++) {
    cI[ci++] = topBase + r;
    cI[ci++] = topBase + ((r + 1) % nR);
    cI[ci++] = tipI;
  }
  for (let r = 0; r < nR; r++) {
    cI[ci++] = cvBase + ((r + 1) % nR);
    cI[ci++] = cvBase + r;
    cI[ci++] = btmI;
  }
};

/**
 * Writes a merged trunk's triangles: sides, bottom cap, top cap. Its vertices
 * start at `tvBase`: the bottom ring, the top ring, the bottom and top centre.
 */
const writeTrunkIndices = (tI: Uint32Array, start: number, tvBase: number) => {
  let ti = start;
  const bci = tvBase + TSEG * 2;
  const tci = bci + 1;
  for (let seg = 0; seg < TSEG; seg++) {
    const sn = (seg + 1) % TSEG;
    tI[ti++] = tvBase + seg;
    tI[ti++] = tvBase + sn;
    tI[ti++] = tvBase + TSEG + seg;
    tI[ti++] = tvBase + sn;
    tI[ti++] = tvBase + TSEG + sn;
    tI[ti++] = tvBase + TSEG + seg;
  }
  for (let seg = 0; seg < TSEG; seg++) {
    tI[ti++] = tvBase + ((seg + 1) % TSEG);
    tI[ti++] = tvBase + seg;
    tI[ti++] = bci;
  }
  for (let seg = 0; seg < TSEG; seg++) {
    tI[ti++] = tvBase + TSEG + seg;
    tI[ti++] = tvBase + TSEG + ((seg + 1) % TSEG);
    tI[ti++] = tci;
  }
};

/** The colours a mesh draws and the ones a highlight restores. */
const colorArrays = (mesh: THREE.Mesh) => {
  const attribute = mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
  return {
    attribute,
    colors: attribute.array as Float32Array,
    original: mesh.userData.originalColors as Float32Array,
  };
};

/** Paints a place's crown from `crownColors`, the underside darker. */
const paintCrown = (
  crowns: LoftCrowns,
  merged: MergedCrowns,
  k: number,
  upload: boolean
) => {
  const i = merged.crowns[k];
  const { attribute, colors, original } = colorArrays(merged.crownMesh);
  const vertexStart = merged.vertexStarts[k];
  const vertexEnd = merged.vertexStarts[k + 1];
  const underside = vertexEnd - 1;
  const source = crowns.crownColors;
  for (let v = vertexStart; v < vertexEnd; v++) {
    const factor = v === underside ? CROWN_UNDERSIDE_SHADE : 1;
    for (let c = 0; c < 3; c++) {
      const value = source[i * 3 + c] * factor;
      colors[v * 3 + c] = value;
      original[v * 3 + c] = value;
    }
  }
  if (!upload) return;
  attribute.addUpdateRange(vertexStart * 3, (vertexEnd - vertexStart) * 3);
  attribute.needsUpdate = true;
};

/** Paints a place's trunk from `trunkColors`. */
const paintTrunk = (crowns: LoftCrowns, merged: MergedCrowns, k: number) => {
  const i = merged.crowns[k];
  const { attribute, colors, original } = colorArrays(merged.trunkMesh);
  const vertexStart = k * TRUNK_VERTICES;
  const vertexEnd = vertexStart + TRUNK_VERTICES;
  for (let v = vertexStart; v < vertexEnd; v++) {
    for (let c = 0; c < 3; c++) {
      const value = crowns.trunkColors[i * 3 + c];
      colors[v * 3 + c] = value;
      original[v * 3 + c] = value;
    }
  }
  attribute.addUpdateRange(vertexStart * 3, TRUNK_VERTICES * 3);
  attribute.needsUpdate = true;
};

/** Build a Map<sourceIndex, VertexRange[]> for O(1) lookup during highlight. */
function buildSourceIndexMap(ranges: VertexRange[]): Map<number, VertexRange[]> {
  const map = new Map<number, VertexRange[]>();
  for (const r of ranges) {
    const existing = map.get(r.sourceIndex);
    if (existing) {
      existing.push(r);
    } else {
      map.set(r.sourceIndex, [r]);
    }
  }
  return map;
}

/**
 * Hands the shown places to picking and highlighting, which read the meshes'
 * userData, and counts their triangles.
 */
const listShown = (merged: MergedCrowns) => {
  const shown = (_: unknown, k: number) => merged.shown[k] === 1;
  const crownFaces = merged.crownFaceRanges.filter(shown);
  const trunkFaces = merged.trunkFaceRanges.filter(shown);
  const crownVertices = merged.crownVertexRanges.filter(shown);
  const trunkVertices = merged.trunkVertexRanges.filter(shown);
  const lists: [THREE.Mesh, FaceRange[], VertexRange[]][] = [
    [merged.crownMesh, crownFaces, crownVertices],
    [merged.trunkMesh, trunkFaces, trunkVertices],
  ];
  merged.shownTriangles = 0;
  for (const [mesh, faces, vertices] of lists) {
    mesh.userData.faceRanges = faces;
    mesh.userData.vertexRanges = vertices;
    mesh.userData.sourceIndexMap = buildSourceIndexMap(vertices);
    for (const range of faces) {
      merged.shownTriangles += range.faceEnd - range.faceStart;
    }
  }
};

/**
 * Merges the given crowns, outline and all, into one crown and one trunk mesh,
 * a place per crown in the given order, every place shown.
 */
function buildMerged(
  crowns: LoftCrowns,
  order: ArrayLike<number>,
  slotCount: number,
  suffix: string
): MergedCrowns {
  const { trees, originMerc, mScale, config, numSlices } = crowns;

  const vertexStarts = new Uint32Array(slotCount + 1);
  const indexStarts = new Uint32Array(slotCount + 1);
  for (let k = 0; k < slotCount; k++) {
    const nR = trees[order[k]].ring!.length;
    // Crown: slices x ring verts + tip + bottom center
    vertexStarts[k + 1] = vertexStarts[k] + nR * numSlices + 2;
    indexStarts[k + 1] = indexStarts[k] + crownIndexCount(nR, numSlices);
  }
  const totalCV = vertexStarts[slotCount];
  const totalTV = slotCount * TRUNK_VERTICES;

  const cP = new Float32Array(totalCV * 3);
  const cN = new Float32Array(totalCV * 3);
  const cI = new Uint32Array(indexStarts[slotCount]);

  const tP = new Float32Array(totalTV * 3);
  const tN = new Float32Array(totalTV * 3);
  const tI = new Uint32Array(slotCount * TRUNK_INDICES);

  const slotCrowns = new Int32Array(slotCount);
  const slotOf = new Map<number, number>();
  const crownFaceRanges: FaceRange[] = [];
  const trunkFaceRanges: FaceRange[] = [];
  const crownVertexRanges: VertexRange[] = [];
  const trunkVertexRanges: VertexRange[] = [];

  // What the crowns reach, from their position, outline, profile and height.
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (let k = 0; k < slotCount; k++) {
    const i = order[k];
    slotCrowns[k] = i;
    slotOf.set(i, k);
    const tree = trees[i];
    const ring = tree.ring!;
    const nR = ring.length;
    const entry = config.typeMap![tree.type];
    const profileFn = getProfile(entry.profileName);

    const totalH = tree.heightMax;
    const trunkH = totalH * entry.trunkFrac;
    const crownH = totalH - trunkH;

    // Position in scene-local meters
    const mrc = MercatorCoordinate.fromLngLat(
      [tree.lng, tree.lat],
      tree.elevation
    );
    const bx = (mrc.x - originMerc.x) / mScale;
    const by = (mrc.z - originMerc.z) / mScale;
    const bz = (mrc.y - originMerc.y) / mScale;

    // Ring coordinates to local meter offsets
    const mlng = degToMLng(tree.lat);
    const rl = new Float64Array(nR * 2);
    let ringReach = 0;
    for (let r = 0; r < nR; r++) {
      rl[r * 2] = (ring[r][0] - tree.lng) * mlng;
      rl[r * 2 + 1] = -(ring[r][1] - tree.lat) * DEG_TO_M_LAT;
      ringReach = Math.max(ringReach, Math.hypot(rl[r * 2], rl[r * 2 + 1]));
    }

    const cv = vertexStarts[k];
    let widest = 0;

    // Crown slices
    for (let s = 0; s < numSlices; s++) {
      const t = s / (numSlices - 1);
      const sc = profileFn(t);
      widest = Math.max(widest, Math.abs(sc));
      const y = by + trunkH + t * crownH;

      for (let r = 0; r < nR; r++) {
        const dx = rl[r * 2] * sc;
        const dz = rl[r * 2 + 1] * sc;
        const v3 = (cv + s * nR + r) * 3;

        cP[v3] = bx + dx;
        cP[v3 + 1] = y;
        cP[v3 + 2] = bz + dz;

        // Normal: outward radial + slight upward
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        cN[v3] = dx / len;
        cN[v3 + 1] = 0.3;
        cN[v3 + 2] = dz / len;
      }
    }

    // Tip vertex
    const tipI = cv + numSlices * nR;
    let v3 = tipI * 3;
    cP[v3] = bx;
    cP[v3 + 1] = by + trunkH + crownH;
    cP[v3 + 2] = bz;
    cN[v3] = 0;
    cN[v3 + 1] = 1;
    cN[v3 + 2] = 0;

    // Bottom center vertex
    v3 = (tipI + 1) * 3;
    cP[v3] = bx;
    cP[v3 + 1] = by + trunkH;
    cP[v3 + 2] = bz;
    cN[v3] = 0;
    cN[v3 + 1] = -1;
    cN[v3 + 2] = 0;

    writeCrownIndices(cI, indexStarts[k], cv, nR, numSlices);
    crownVertexRanges.push({
      vertexStart: cv,
      vertexEnd: vertexStarts[k + 1],
      sourceIndex: tree._sourceIndex,
    });
    crownFaceRanges.push({
      faceStart: indexStarts[k] / 3,
      faceEnd: indexStarts[k + 1] / 3,
      sourceIndex: tree._sourceIndex,
    });

    // Trunk cylinder
    const tR = Math.max(0.08, 0.05 * tree.radiusMax);
    const tv = k * TRUNK_VERTICES;

    for (let half = 0; half < 2; half++) {
      const y = half === 0 ? by : by + trunkH;
      const rad = half === 0 ? tR * 1.2 : tR;
      for (let seg = 0; seg < TSEG; seg++) {
        const ang = (seg / TSEG) * Math.PI * 2;
        const co = Math.cos(ang);
        const si = Math.sin(ang);
        v3 = (tv + half * TSEG + seg) * 3;
        tP[v3] = bx + co * rad;
        tP[v3 + 1] = y;
        tP[v3 + 2] = bz + si * rad;
        tN[v3] = co;
        tN[v3 + 1] = 0;
        tN[v3 + 2] = si;
      }
    }

    // Cap centers
    v3 = (tv + TSEG * 2) * 3;
    tP[v3] = bx;
    tP[v3 + 1] = by;
    tP[v3 + 2] = bz;
    tN[v3] = 0;
    tN[v3 + 1] = -1;
    tN[v3 + 2] = 0;
    v3 += 3;
    tP[v3] = bx;
    tP[v3 + 1] = by + trunkH;
    tP[v3 + 2] = bz;
    tN[v3] = 0;
    tN[v3 + 1] = 1;
    tN[v3 + 2] = 0;

    writeTrunkIndices(tI, k * TRUNK_INDICES, tv);
    trunkVertexRanges.push({
      vertexStart: tv,
      vertexEnd: tv + TRUNK_VERTICES,
      sourceIndex: tree._sourceIndex,
    });
    trunkFaceRanges.push({
      faceStart: (k * TRUNK_INDICES) / 3,
      faceEnd: ((k + 1) * TRUNK_INDICES) / 3,
      sourceIndex: tree._sourceIndex,
    });

    const reach = Math.max(ringReach * widest, tR * 1.2);
    minX = Math.min(minX, bx - reach);
    maxX = Math.max(maxX, bx + reach);
    minY = Math.min(minY, by);
    maxY = Math.max(maxY, by + totalH);
    minZ = Math.min(minZ, bz - reach);
    maxZ = Math.max(maxZ, bz + reach);
  }

  // Three sorts the meshes by their bounds' centre each frame. Set here, it
  // spares three a pass over millions of vertices after every build.
  const bounds = new THREE.Sphere();
  new THREE.Box3(
    new THREE.Vector3(minX, minY, minZ),
    new THREE.Vector3(maxX, maxY, maxZ)
  ).getBoundingSphere(bounds);

  const geometry = (
    positions: Float32Array,
    normals: Float32Array,
    indices: Uint32Array
  ) => {
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    result.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    result.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(positions.length), 3)
    );
    result.setIndex(new THREE.BufferAttribute(indices, 1));
    result.boundingSphere = bounds.clone();
    return result;
  };

  const crownMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: true,
  });
  const trunkMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });

  const crownMesh = new THREE.Mesh(geometry(cP, cN, cI), crownMat);
  crownMesh.name = `loft-crowns${suffix}`;
  crownMesh.userData.originalColors = new Float32Array(totalCV * 3);
  crownMesh.frustumCulled = false;

  const trunkMesh = new THREE.Mesh(geometry(tP, tN, tI), trunkMat);
  trunkMesh.name = `loft-trunks${suffix}`;
  trunkMesh.userData.originalColors = new Float32Array(totalTV * 3);
  trunkMesh.frustumCulled = false;

  const merged: MergedCrowns = {
    crownMesh,
    trunkMesh,
    crowns: slotCrowns,
    slotOf,
    vertexStarts,
    indexStarts,
    shown: new Uint8Array(slotCount).fill(1),
    shownTriangles: 0,
    crownFaceRanges,
    trunkFaceRanges,
    crownVertexRanges,
    trunkVertexRanges,
  };
  for (let k = 0; k < slotCount; k++) {
    paintCrown(crowns, merged, k, false);
    paintTrunk(crowns, merged, k);
  }
  // A new geometry goes to the graphics card whole.
  colorArrays(crownMesh).attribute.clearUpdateRanges();
  colorArrays(trunkMesh).attribute.clearUpdateRanges();
  listShown(merged);
  return merged;
}

const disposeMesh = (mesh: THREE.Mesh) => {
  mesh.geometry.dispose();
  if (Array.isArray(mesh.material)) {
    mesh.material.forEach((mat) => mat.dispose());
  } else {
    mesh.material.dispose();
  }
};

const removeMerged = (crowns: LoftCrowns, merged: MergedCrowns | null) => {
  if (!merged) return;
  for (const mesh of [merged.crownMesh, merged.trunkMesh]) {
    crowns.scene.remove(mesh);
    disposeMesh(mesh);
  }
};

/** Hides a place's crown and trunk: every triangle collapses into one vertex. */
const hideSlot = (merged: MergedCrowns, k: number) => {
  const crownIndex = merged.crownMesh.geometry.index!;
  const start = merged.indexStarts[k];
  const end = merged.indexStarts[k + 1];
  (crownIndex.array as Uint32Array).fill(merged.vertexStarts[k], start, end);
  crownIndex.addUpdateRange(start, end - start);
  crownIndex.needsUpdate = true;

  const trunkIndex = merged.trunkMesh.geometry.index!;
  const trunkStart = k * TRUNK_INDICES;
  (trunkIndex.array as Uint32Array).fill(
    k * TRUNK_VERTICES,
    trunkStart,
    trunkStart + TRUNK_INDICES
  );
  trunkIndex.addUpdateRange(trunkStart, TRUNK_INDICES);
  trunkIndex.needsUpdate = true;
  merged.shown[k] = 0;
};

/**
 * Shows a hidden place's crown and trunk again, in the colours they have now:
 * a highlight dropped by the split may still sit on them.
 */
const showSlot = (crowns: LoftCrowns, merged: MergedCrowns, k: number) => {
  const nR = crowns.trees[merged.crowns[k]].ring!.length;
  const crownIndex = merged.crownMesh.geometry.index!;
  const start = merged.indexStarts[k];
  writeCrownIndices(
    crownIndex.array as Uint32Array,
    start,
    merged.vertexStarts[k],
    nR,
    crowns.numSlices
  );
  crownIndex.addUpdateRange(start, merged.indexStarts[k + 1] - start);
  crownIndex.needsUpdate = true;

  const trunkIndex = merged.trunkMesh.geometry.index!;
  const trunkStart = k * TRUNK_INDICES;
  writeTrunkIndices(
    trunkIndex.array as Uint32Array,
    trunkStart,
    k * TRUNK_VERTICES
  );
  trunkIndex.addUpdateRange(trunkStart, TRUNK_INDICES);
  trunkIndex.needsUpdate = true;

  paintCrown(crowns, merged, k, true);
  paintTrunk(crowns, merged, k);
  merged.shown[k] = 1;
};

/** Packs every near crown into one mesh pair, in place of the merged ones. */
const packNear = (crowns: LoftCrowns) => {
  removeMerged(crowns, crowns.packed);
  removeMerged(crowns, crowns.added);
  crowns.added = null;
  crowns.packed =
    crowns.nearCount > 0
      ? buildMerged(crowns, crowns.near, crowns.nearCount, "")
      : null;
  if (crowns.packed) {
    crowns.scene.add(crowns.packed.crownMesh, crowns.packed.trunkMesh);
  }
};

/**
 * Brings the merged meshes up to the near crowns: hides the packed crowns that
 * left, shows the ones that came back, and draws the near ones without a place
 * in a mesh pair of their own. Packs every near crown anew once too many
 * places are hidden or too many crowns have none.
 */
const writeNear = (crowns: LoftCrowns) => {
  const packed = crowns.packed;
  if (!packed) {
    packNear(crowns);
    return;
  }
  const added: number[] = [];
  for (let k = 0; k < crowns.nearCount; k++) {
    if (!packed.slotOf.has(crowns.near[k])) added.push(crowns.near[k]);
  }
  const slots = packed.crowns.length;
  const hidden = slots - (crowns.nearCount - added.length);
  if (
    added.length >
      Math.max(ADDED_BEFORE_REPACK, slots * ADDED_SHARE_BEFORE_REPACK) ||
    hidden > slots * HIDDEN_SHARE_BEFORE_REPACK
  ) {
    packNear(crowns);
    return;
  }

  const isNear = new Uint8Array(crowns.count);
  for (let k = 0; k < crowns.nearCount; k++) isNear[crowns.near[k]] = 1;
  let changed = false;
  for (let k = 0; k < slots; k++) {
    const near = isNear[packed.crowns[k]];
    if (near === packed.shown[k]) continue;
    if (near) showSlot(crowns, packed, k);
    else hideSlot(packed, k);
    changed = true;
  }
  if (changed) listShown(packed);

  const before = crowns.added?.crowns;
  const same =
    before !== undefined
      ? before.length === added.length && added.every((i, k) => before[k] === i)
      : added.length === 0;
  if (same) return;
  removeMerged(crowns, crowns.added);
  crowns.added =
    added.length > 0 ? buildMerged(crowns, added, added.length, "-added") : null;
  if (crowns.added) {
    crowns.scene.add(crowns.added.crownMesh, crowns.added.trunkMesh);
  }
};

/** Paints the merged crowns from `crownColors`, the undersides darker. */
const writeNearColors = (crowns: LoftCrowns) => {
  for (const merged of [crowns.packed, crowns.added]) {
    if (!merged) continue;
    for (let k = 0; k < merged.crowns.length; k++) {
      paintCrown(crowns, merged, k, false);
    }
    // As a range, so a place written in the same frame does not narrow it.
    const { attribute } = colorArrays(merged.crownMesh);
    attribute.addUpdateRange(0, attribute.array.length);
    attribute.needsUpdate = true;
  }
};

const writeCoarse = (
  mesh: THREE.InstancedMesh,
  order: readonly number[],
  crowns: LoftCrowns,
  colors: Float32Array,
  withMatrices: boolean
) => {
  const count = order.length;
  const instanceColor = mesh.instanceColor!;
  const colorArray = instanceColor.array as Float32Array;
  for (let k = 0; k < count; k++) {
    const i = order[k];
    colorArray[k * 3] = colors[i * 3];
    colorArray[k * 3 + 1] = colors[i * 3 + 1];
    colorArray[k * 3 + 2] = colors[i * 3 + 2];
  }
  instanceColor.clearUpdateRanges();
  instanceColor.addUpdateRange(0, count * 3);
  instanceColor.needsUpdate = true;
  if (!withMatrices) return;

  const matrixArray = mesh.instanceMatrix.array as Float32Array;
  const sourceIndices = new Array<number>(count);
  for (let k = 0; k < count; k++) {
    const i = order[k];
    for (let e = 0; e < 16; e++) {
      matrixArray[k * 16 + e] = crowns.coarseMatrices[i * 16 + e];
    }
    sourceIndices[k] = crowns.sourceIndices[i];
  }
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, count * 16);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.count = count;
  // instance id -> source feature, for picking and highlighting
  mesh.userData.sourceIndices = sourceIndices;
};

/** Writes the far crowns into the coarse meshes of their type; only colours when `colorsOnly`. */
const writeFar = (crowns: LoftCrowns, colorsOnly = false) => {
  const byType = new Map<string, number[]>();
  for (const type of crowns.coarse.keys()) byType.set(type, []);
  for (let k = 0; k < crowns.farCount; k++) {
    const i = crowns.far[k];
    byType.get(crowns.trees[i].type)!.push(i);
  }
  for (const [type, order] of byType) {
    const { crown, trunk } = crowns.coarse.get(type)!;
    writeCoarse(crown, order, crowns, crowns.crownColors, !colorsOnly);
    writeCoarse(trunk, order, crowns, crowns.trunkColors, !colorsOnly);
  }
};

const indexTriangles = (geometry: THREE.BufferGeometry): number =>
  (geometry.index ? geometry.index.count : geometry.attributes.position.count) /
  3;

/** What the scene's loft crowns draw right now. */
const drawnStats = (
  crowns: LoftCrowns
): Pick<FactoryStats, "triangles" | "drawCalls"> => {
  let triangles = 0;
  let drawCalls = 0;
  for (const merged of [crowns.packed, crowns.added]) {
    if (!merged) continue;
    drawCalls += 2;
    triangles += merged.shownTriangles;
  }
  for (const { crown, trunk } of crowns.coarse.values()) {
    for (const mesh of [crown, trunk]) {
      if (mesh.count === 0) continue;
      drawCalls++;
      triangles += mesh.count * indexTriangles(mesh.geometry);
    }
  }
  return { triangles, drawCalls };
};

/**
 * Splits the scene's loft crowns by how wide they are on screen: from
 * `FULL_CROWN_MIN_PX` they are merged with their outline, below it drawn as a
 * coarse round crown, below `CROWN_MIN_PX` not at all. A crown behind the
 * camera stays coarse; its shadow can still fall into view. A move changes
 * the merged meshes only where crowns came or left, see `writeNear`.
 *
 * @returns what the crowns draw now, or null when the split did not change
 */
export function updateLoftCrownDetail(
  scene: THREE.Object3D,
  view: CrownDetailView
): Pick<FactoryStats, "triangles" | "drawCalls"> | null {
  const crowns = crownsByScene.get(scene);
  if (!crowns || crowns.count === 0) return null;
  const split = splitCrownsByWidth(crowns.spheres, crowns.count, view);
  if (sameCrownSplit(split, crowns)) return null;
  const nearChanged =
    split.nearCount !== crowns.nearCount ||
    split.near.subarray(0, split.nearCount).some((v, k) => v !== crowns.near[k]);
  crowns.near = split.near;
  crowns.nearCount = split.nearCount;
  crowns.far = split.far;
  crowns.farCount = split.farCount;
  if (nearChanged) writeNear(crowns);
  writeFar(crowns);
  return drawnStats(crowns);
}

/**
 * Build the loft crowns of all features: each crown follows its outline ring,
 * scaled by its type's profile. Features without ring data get a circular
 * ring fallback.
 *
 * All crowns start as coarse round stand-ins (two draw calls per type);
 * `updateLoftCrownDetail` merges the ones near enough with their outline into
 * one crown Mesh + one trunk Mesh. Building every outline up front costs
 * about 800 triangles per crown, too much for a city district.
 */
export function buildLoftMeshes(
  features: MappedFeature[],
  scene: THREE.Scene,
  originMerc: MercatorCoordinate,
  mScale: number,
  config: Carma3dConfig,
  numSlices = 14
): FactoryStats {
  // Remove old tree meshes (keep lights and building meshes)
  const toRemove = scene.children.filter(
    (c): c is THREE.Mesh =>
      (c as THREE.Mesh).isMesh === true &&
      !(c as THREE.Mesh).userData.isBuilding,
  );
  for (const m of toRemove) {
    disposeMesh(m);
    scene.remove(m);
  }
  const previous = crownsByScene.get(scene);
  if (previous) scene.remove(previous.anchor);
  crownsByScene.delete(scene);

  const typeMap = config.typeMap ?? {};
  const trees = features
    .filter((f) => typeMap[f.type])
    .map((f) =>
      f.ring && f.ring.length >= 3
        ? f
        : { ...f, ring: makeCircleRing(f.lng, f.lat, f.radiusMax) }
    );
  if (trees.length === 0) {
    return { treeCount: 0, triangles: 0, drawCalls: 0 };
  }

  const count = trees.length;
  const spheres = new Float32Array(count * 4);
  const coarseMatrices = new Float32Array(count * 16);
  const crownColors = new Float32Array(count * 3);
  const crownLightness = new Float32Array(count);
  const trunkColors = new Float32Array(count * 3);
  const trunkBaseCol = new THREE.Color(config.trunkColors![0]);
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  const perType = new Map<string, number>();

  for (let i = 0; i < count; i++) {
    const tree = trees[i];
    const entry = typeMap[tree.type];
    perType.set(tree.type, (perType.get(tree.type) ?? 0) + 1);

    const mrc = MercatorCoordinate.fromLngLat(
      [tree.lng, tree.lat],
      tree.elevation
    );
    const bx = (mrc.x - originMerc.x) / mScale;
    const by = (mrc.z - originMerc.z) / mScale;
    const bz = (mrc.y - originMerc.y) / mScale;

    // The outline's middle and its mean distance from it: where the coarse
    // stand-in stands and how wide it is.
    const ring = tree.ring!;
    const mlng = degToMLng(tree.lat);
    let cx = 0;
    let cz = 0;
    for (const [lng, lat] of ring) {
      cx += (lng - tree.lng) * mlng;
      cz -= (lat - tree.lat) * DEG_TO_M_LAT;
    }
    cx /= ring.length;
    cz /= ring.length;
    let radius = 0;
    for (const [lng, lat] of ring) {
      radius += Math.hypot(
        (lng - tree.lng) * mlng - cx,
        -(lat - tree.lat) * DEG_TO_M_LAT - cz
      );
    }
    radius = radius / ring.length || tree.radiusMax;

    const trunkH = tree.heightMax * entry.trunkFrac;
    const crownH = tree.heightMax - trunkH;
    spheres[i * 4] = bx + cx;
    spheres[i * 4 + 1] = by + trunkH + crownH / 2;
    spheres[i * 4 + 2] = bz + cz;
    spheres[i * 4 + 3] = radius;

    position.set(bx + cx, by, bz + cz);
    scale.set(radius, tree.heightMax, radius);
    matrix.compose(position, upright, scale).toArray(coarseMatrices, i * 16);

    crownLightness[i] = randomCrownLightness();
    color
      .set(tree.color ?? entry.defaultColor)
      .offsetHSL(0, 0, crownLightness[i]);
    crownColors.set([color.r, color.g, color.b], i * 3);

    color.copy(trunkBaseCol).offsetHSL(0, 0, Math.random() * 0.04 - 0.02);
    trunkColors.set([color.r, color.g, color.b], i * 3);
  }

  // Coarse stand-ins: a tree 1 m wide and 1 m high, scaled per crown.
  const coarse = new Map<string, CoarseTrees>();
  const instancedMesh = (
    name: string,
    geometry: THREE.BufferGeometry,
    capacity: number
  ): THREE.InstancedMesh => {
    const material = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      flatShading: true,
      depthWrite: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(capacity * 3),
      3
    );
    mesh.frustumCulled = false;
    return mesh;
  };
  for (const [type, capacity] of perType) {
    const entry = typeMap[type];
    const shapes = buildCoarseTreeShapes({
      profileName: entry.profileName,
      baseDims: { height: 1, radius: 1 },
      trunkFrac: entry.trunkFrac,
    });
    coarse.set(type, {
      crown: instancedMesh(`crown-coarse-${type}`, shapes.crown, capacity),
      trunk: instancedMesh(`trunk-coarse-${type}`, shapes.trunk, capacity),
    });
  }

  const all = new Int32Array(count);
  for (let i = 0; i < count; i++) all[i] = i;
  const anchor = new THREE.Group();
  anchor.name = "loft-crown-colors";
  const crowns: LoftCrowns = {
    scene,
    trees,
    originMerc,
    mScale,
    config,
    numSlices,
    count,
    spheres,
    coarseMatrices,
    crownColors,
    trunkColors,
    sourceIndices: trees.map((tree) => tree._sourceIndex),
    coarse,
    packed: null,
    added: null,
    anchor,
    near: new Int32Array(count),
    nearCount: 0,
    far: all,
    farCount: count,
  };
  writeFar(crowns);
  rememberCrownColors(anchor, {
    sourceIndices: crowns.sourceIndices,
    defaultColors: trees.map((tree) => typeMap[tree.type].defaultColor),
    lightness: crownLightness,
    colors: crownColors,
    commit: () => {
      writeNearColors(crowns);
      writeFar(crowns, true);
    },
  });
  scene.add(anchor);
  for (const { crown, trunk } of coarse.values()) scene.add(crown, trunk);
  crownsByScene.set(scene, crowns);

  return { treeCount: count, ...drawnStats(crowns) };
}
