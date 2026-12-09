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
//  Merged loft mode: the near crowns -> ONE crown mesh + ONE trunk mesh,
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

/**
 * The loft crowns of one scene. The arrays hold every crown in build order;
 * the near ones are merged into `crownMesh`/`trunkMesh` with their outline,
 * the far ones drawn by the coarse meshes of their type, see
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
  crownMesh: THREE.Mesh | null;
  trunkMesh: THREE.Mesh | null;
  /** vertices of the near crowns in `crownMesh`, parallel to `near` */
  nearVertexRanges: VertexRange[];
  /** carries the colour record; the merged meshes come and go */
  anchor: THREE.Object3D;
}

const crownsByScene = new WeakMap<THREE.Object3D, LoftCrowns>();

interface BuildResult {
  crownGeo: THREE.BufferGeometry;
  trunkGeo: THREE.BufferGeometry;
  crownTris: number;
  trunkTris: number;
  crownFaceRanges: FaceRange[];
  trunkFaceRanges: FaceRange[];
  crownVertexRanges: VertexRange[];
  trunkVertexRanges: VertexRange[];
}

/** Merges the near crowns, outline and all, into one crown and one trunk geometry. */
function buildMergedGeometry(crowns: LoftCrowns): BuildResult {
  const { near, nearCount, trees, originMerc, mScale, config, numSlices } =
    crowns;

  // Pass 1: count totals
  let totalCV = 0;
  let totalCI = 0;
  for (let k = 0; k < nearCount; k++) {
    const nR = trees[near[k]].ring!.length;
    // Crown: slices x ring verts + tip + bottom center
    totalCV += nR * numSlices + 2;
    // Sides + tip fan + bottom fan
    totalCI += (numSlices - 1) * nR * 6 + nR * 3 + nR * 3;
  }
  // Trunk: top ring + bottom ring + 2 cap centers; side quads + bottom fan + top fan
  const totalTV = nearCount * (TSEG * 2 + 2);
  const totalTI = nearCount * (TSEG * 6 + TSEG * 3 + TSEG * 3);

  const cP = new Float32Array(totalCV * 3);
  const cN = new Float32Array(totalCV * 3);
  const cC = new Float32Array(totalCV * 3);
  const cI = new Uint32Array(totalCI);

  const tP = new Float32Array(totalTV * 3);
  const tN = new Float32Array(totalTV * 3);
  const tC = new Float32Array(totalTV * 3);
  const tI = new Uint32Array(totalTI);

  let cv = 0;
  let ci = 0;
  let tv = 0;
  let ti = 0;

  const crownFaceRanges: FaceRange[] = [];
  const trunkFaceRanges: FaceRange[] = [];
  const crownVertexRanges: VertexRange[] = [];
  const trunkVertexRanges: VertexRange[] = [];

  // Pass 2: build geometry
  for (let k = 0; k < nearCount; k++) {
    const i = near[k];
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
    for (let r = 0; r < nR; r++) {
      rl[r * 2] = (ring[r][0] - tree.lng) * mlng;
      rl[r * 2 + 1] = -(ring[r][1] - tree.lat) * DEG_TO_M_LAT;
    }

    const cr = crowns.crownColors[i * 3];
    const cg = crowns.crownColors[i * 3 + 1];
    const cb = crowns.crownColors[i * 3 + 2];

    const cvBase = cv;
    const crownFaceStart = ci / 3;

    // Crown slices
    for (let s = 0; s < numSlices; s++) {
      const t = s / (numSlices - 1);
      const sc = profileFn(t);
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

        cC[v3] = cr;
        cC[v3 + 1] = cg;
        cC[v3 + 2] = cb;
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
    cC[v3] = cr;
    cC[v3 + 1] = cg;
    cC[v3 + 2] = cb;

    // Bottom center vertex
    const btmI = tipI + 1;
    v3 = btmI * 3;
    cP[v3] = bx;
    cP[v3 + 1] = by + trunkH;
    cP[v3 + 2] = bz;
    cN[v3] = 0;
    cN[v3 + 1] = -1;
    cN[v3 + 2] = 0;
    cC[v3] = cr * CROWN_UNDERSIDE_SHADE;
    cC[v3 + 1] = cg * CROWN_UNDERSIDE_SHADE;
    cC[v3 + 2] = cb * CROWN_UNDERSIDE_SHADE;

    // Side quads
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

    // Tip fan
    const topBase = cvBase + (numSlices - 1) * nR;
    for (let r = 0; r < nR; r++) {
      cI[ci++] = topBase + r;
      cI[ci++] = topBase + ((r + 1) % nR);
      cI[ci++] = tipI;
    }

    // Bottom cap fan
    for (let r = 0; r < nR; r++) {
      cI[ci++] = cvBase + ((r + 1) % nR);
      cI[ci++] = cvBase + r;
      cI[ci++] = btmI;
    }

    crownVertexRanges.push({ vertexStart: cvBase, vertexEnd: cv + numSlices * nR + 2, sourceIndex: tree._sourceIndex });
    cv += numSlices * nR + 2;
    crownFaceRanges.push({ faceStart: crownFaceStart, faceEnd: ci / 3, sourceIndex: tree._sourceIndex });

    // Trunk cylinder
    const tR = Math.max(0.08, 0.05 * tree.radiusMax);
    const tvBase = tv;
    const trunkFaceStart = ti / 3;

    const tr = crowns.trunkColors[i * 3];
    const tg = crowns.trunkColors[i * 3 + 1];
    const tb = crowns.trunkColors[i * 3 + 2];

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
        tC[v3] = tr;
        tC[v3 + 1] = tg;
        tC[v3 + 2] = tb;
      }
    }

    // Cap centers
    const bci = tv + TSEG * 2;
    const tci = bci + 1;
    v3 = bci * 3;
    tP[v3] = bx;
    tP[v3 + 1] = by;
    tP[v3 + 2] = bz;
    tN[v3] = 0;
    tN[v3 + 1] = -1;
    tN[v3 + 2] = 0;
    tC[v3] = tr;
    tC[v3 + 1] = tg;
    tC[v3 + 2] = tb;
    v3 = tci * 3;
    tP[v3] = bx;
    tP[v3 + 1] = by + trunkH;
    tP[v3 + 2] = bz;
    tN[v3] = 0;
    tN[v3 + 1] = 1;
    tN[v3 + 2] = 0;
    tC[v3] = tr;
    tC[v3 + 1] = tg;
    tC[v3 + 2] = tb;

    // Side quads
    for (let seg = 0; seg < TSEG; seg++) {
      const sn = (seg + 1) % TSEG;
      tI[ti++] = tvBase + seg;
      tI[ti++] = tvBase + sn;
      tI[ti++] = tvBase + TSEG + seg;
      tI[ti++] = tvBase + sn;
      tI[ti++] = tvBase + TSEG + sn;
      tI[ti++] = tvBase + TSEG + seg;
    }
    // Bottom cap
    for (let seg = 0; seg < TSEG; seg++) {
      tI[ti++] = tvBase + ((seg + 1) % TSEG);
      tI[ti++] = tvBase + seg;
      tI[ti++] = bci;
    }
    // Top cap
    for (let seg = 0; seg < TSEG; seg++) {
      tI[ti++] = tvBase + TSEG + seg;
      tI[ti++] = tvBase + TSEG + ((seg + 1) % TSEG);
      tI[ti++] = tci;
    }

    trunkVertexRanges.push({ vertexStart: tvBase, vertexEnd: tv + TSEG * 2 + 2, sourceIndex: tree._sourceIndex });
    tv += TSEG * 2 + 2;
    trunkFaceRanges.push({ faceStart: trunkFaceStart, faceEnd: ti / 3, sourceIndex: tree._sourceIndex });
  }

  // Build BufferGeometry objects
  const crownGeo = new THREE.BufferGeometry();
  crownGeo.setAttribute("position", new THREE.BufferAttribute(cP, 3));
  crownGeo.setAttribute("normal", new THREE.BufferAttribute(cN, 3));
  crownGeo.setAttribute("color", new THREE.BufferAttribute(cC, 3));
  crownGeo.setIndex(new THREE.BufferAttribute(cI, 1));

  const trunkGeo = new THREE.BufferGeometry();
  trunkGeo.setAttribute("position", new THREE.BufferAttribute(tP, 3));
  trunkGeo.setAttribute("normal", new THREE.BufferAttribute(tN, 3));
  trunkGeo.setAttribute("color", new THREE.BufferAttribute(tC, 3));
  trunkGeo.setIndex(new THREE.BufferAttribute(tI, 1));

  return {
    crownGeo,
    trunkGeo,
    crownTris: ci / 3,
    trunkTris: ti / 3,
    crownFaceRanges,
    trunkFaceRanges,
    crownVertexRanges,
    trunkVertexRanges,
  };
}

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

const disposeMesh = (mesh: THREE.Mesh) => {
  mesh.geometry.dispose();
  if (Array.isArray(mesh.material)) {
    mesh.material.forEach((mat) => mat.dispose());
  } else {
    mesh.material.dispose();
  }
};

/** Builds the merged meshes of the near crowns anew, in place of the old ones. */
const writeNear = (crowns: LoftCrowns) => {
  for (const old of [crowns.crownMesh, crowns.trunkMesh]) {
    if (!old) continue;
    crowns.scene.remove(old);
    disposeMesh(old);
  }
  crowns.crownMesh = null;
  crowns.trunkMesh = null;
  crowns.nearVertexRanges = [];
  if (crowns.nearCount === 0) return;

  const result = buildMergedGeometry(crowns);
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

  const crownMesh = new THREE.Mesh(result.crownGeo, crownMat);
  crownMesh.name = "loft-crowns";
  crownMesh.userData.faceRanges = result.crownFaceRanges;
  crownMesh.userData.vertexRanges = result.crownVertexRanges;
  crownMesh.userData.originalColors = (result.crownGeo.getAttribute("color") as THREE.BufferAttribute).array.slice();
  crownMesh.userData.sourceIndexMap = buildSourceIndexMap(result.crownVertexRanges);
  crownMesh.frustumCulled = false;

  const trunkMesh = new THREE.Mesh(result.trunkGeo, trunkMat);
  trunkMesh.name = "loft-trunks";
  trunkMesh.userData.faceRanges = result.trunkFaceRanges;
  trunkMesh.userData.vertexRanges = result.trunkVertexRanges;
  trunkMesh.userData.originalColors = (result.trunkGeo.getAttribute("color") as THREE.BufferAttribute).array.slice();
  trunkMesh.userData.sourceIndexMap = buildSourceIndexMap(result.trunkVertexRanges);
  trunkMesh.frustumCulled = false;

  crowns.crownMesh = crownMesh;
  crowns.trunkMesh = trunkMesh;
  crowns.nearVertexRanges = result.crownVertexRanges;
  crowns.scene.add(crownMesh, trunkMesh);
};

/** Paints the near crowns' vertices from `crownColors`, the underside darker. */
const writeNearColors = (crowns: LoftCrowns) => {
  const mesh = crowns.crownMesh;
  if (!mesh) return;
  const attribute = mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
  const colors = attribute.array as Float32Array;
  const source = crowns.crownColors;
  for (let k = 0; k < crowns.nearCount; k++) {
    const i = crowns.near[k];
    const { vertexStart, vertexEnd } = crowns.nearVertexRanges[k];
    const underside = vertexEnd - 1;
    for (let v = vertexStart; v < vertexEnd; v++) {
      const factor = v === underside ? CROWN_UNDERSIDE_SHADE : 1;
      colors[v * 3] = source[i * 3] * factor;
      colors[v * 3 + 1] = source[i * 3 + 1] * factor;
      colors[v * 3 + 2] = source[i * 3 + 2] * factor;
    }
  }
  // What a highlight restores from; it must show the new colours too.
  (mesh.userData.originalColors as Float32Array).set(colors);
  attribute.needsUpdate = true;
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
  for (const mesh of [crowns.crownMesh, crowns.trunkMesh]) {
    if (!mesh) continue;
    drawCalls++;
    triangles += indexTriangles(mesh.geometry);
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
 * camera stays coarse; its shadow can still fall into view.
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
 * `updateLoftCrownDetail` merges the ones near enough into ONE crown Mesh +
 * ONE trunk Mesh with their outline. Building every outline up front costs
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
    crownMesh: null,
    trunkMesh: null,
    nearVertexRanges: [],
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
