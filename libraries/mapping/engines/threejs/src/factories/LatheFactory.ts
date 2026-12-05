import { MercatorCoordinate } from "maplibre-gl";
import * as THREE from "three";

import { getProfile } from "../profileRegistry";
import type { Carma3dConfig, MappedFeature, FactoryStats } from "../types";
import { randomCrownLightness, rememberCrownColors } from "./crownColors";
// ─────────────────────────────────────────────────────────────
//  Instanced mode: prototype geometry + InstancedMesh per type
// ─────────────────────────────────────────────────────────────

/** Crowns at least this wide on screen, in CSS pixels, get their full shape. */
export const FULL_CROWN_MIN_PX = 12;
/** Crowns narrower than this on screen, in CSS pixels, are left out. */
export const CROWN_MIN_PX = 1;

interface Prototype {
  trunk: THREE.BufferGeometry;
  crown: THREE.BufferGeometry;
  /** the same crown in a few faces, for crowns a few pixels wide */
  coarseCrown: THREE.BufferGeometry;
  /** a three-sided trunk without caps, for the coarse crowns */
  coarseTrunk: THREE.BufferGeometry;
  baseHeight: number;
  baseRadius: number;
}

function makeCrown(
  profileFn: (t: number) => number,
  R: number,
  H: number,
  segments = 16,
  latheSegs = 8
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    pts.push(new THREE.Vector2(profileFn(t) * R, t * H));
  }
  pts.push(new THREE.Vector2(0, H));
  return new THREE.LatheGeometry(pts, latheSegs);
}

function buildPrototype(entry: {
  profileName: string;
  baseDims: { height: number; radius: number };
  trunkFrac: number;
}): Prototype {
  const { height, radius } = entry.baseDims;
  const trunkH = height * entry.trunkFrac;
  const crownH = height - trunkH;

  const trunkTopR = 0.06 * radius;
  const trunkBotR = 0.088 * radius;
  const trunk = new THREE.CylinderGeometry(trunkTopR, trunkBotR, trunkH, 6);
  trunk.translate(0, trunkH / 2, 0);
  const coarseTrunk = new THREE.CylinderGeometry(
    trunkTopR,
    trunkBotR,
    trunkH,
    3,
    1,
    true
  );
  coarseTrunk.translate(0, trunkH / 2, 0);

  const profileFn = getProfile(entry.profileName);
  const crown = makeCrown(profileFn, radius, crownH, 16, 8);
  crown.translate(0, trunkH, 0);
  crown.computeVertexNormals();
  const coarseCrown = makeCrown(profileFn, radius, crownH, 3, 5);
  coarseCrown.translate(0, trunkH, 0);
  coarseCrown.computeVertexNormals();

  return {
    trunk,
    crown,
    coarseCrown,
    coarseTrunk,
    baseHeight: height,
    baseRadius: radius,
  };
}

/**
 * The crowns of one type. The meshes draw them in two shares: the near ones
 * full, the far ones coarse, see `updateLatheCrownDetail`. The arrays here
 * hold every crown in build order and are what the meshes are written from.
 */
interface LatheCrownGroup {
  count: number;
  matrices: Float32Array;
  crownColors: Float32Array;
  trunkColors: Float32Array;
  sourceIndices: number[];
  /** crown centre (scene-local metres) and horizontal radius, four per crown */
  spheres: Float32Array;
  full: THREE.InstancedMesh;
  trunk: THREE.InstancedMesh;
  coarse: THREE.InstancedMesh;
  coarseTrunk: THREE.InstancedMesh;
  /** crowns drawn full, then coarse, as indices into the arrays above */
  near: Int32Array;
  nearCount: number;
  far: Int32Array;
  farCount: number;
}

const groupsByScene = new WeakMap<THREE.Object3D, LatheCrownGroup[]>();

const writeInstances = (
  mesh: THREE.InstancedMesh,
  order: Int32Array,
  count: number,
  group: LatheCrownGroup,
  colors: Float32Array,
  withMatrices: boolean
) => {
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
      matrixArray[k * 16 + e] = group.matrices[i * 16 + e];
    }
    sourceIndices[k] = group.sourceIndices[i];
  }
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceMatrix.addUpdateRange(0, count * 16);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.count = count;
  // instance id -> source feature, for picking and highlighting
  mesh.userData.sourceIndices = sourceIndices;
};

/** Writes the group's crowns into its meshes; only colours when `colorsOnly`. */
const writeGroup = (group: LatheCrownGroup, colorsOnly = false) => {
  const { near, nearCount, far, farCount } = group;
  const matrices = !colorsOnly;
  writeInstances(group.full, near, nearCount, group, group.crownColors, matrices);
  writeInstances(group.trunk, near, nearCount, group, group.trunkColors, matrices);
  writeInstances(group.coarse, far, farCount, group, group.crownColors, matrices);
  writeInstances(
    group.coarseTrunk,
    far,
    farCount,
    group,
    group.trunkColors,
    matrices
  );
};

const indexTriangles = (geometry: THREE.BufferGeometry): number =>
  (geometry.index ? geometry.index.count : geometry.attributes.position.count) /
  3;

/** What the scene's crowns draw right now. */
const drawnStats = (
  groups: readonly LatheCrownGroup[]
): Pick<FactoryStats, "triangles" | "drawCalls"> => {
  let triangles = 0;
  let drawCalls = 0;
  for (const group of groups) {
    for (const mesh of [group.full, group.trunk, group.coarse, group.coarseTrunk]) {
      if (mesh.count === 0) continue;
      drawCalls++;
      triangles += mesh.count * indexTriangles(mesh.geometry);
    }
  }
  return { triangles, drawCalls };
};

/** The camera a split by on-screen size is made for. */
export interface CrownDetailView {
  /** scene-local metres to clip space */
  projection: THREE.Matrix4;
  /** the map's size in CSS pixels */
  width: number;
  height: number;
}

/**
 * Splits the scene's lathe crowns by how wide they are on screen: from
 * `FULL_CROWN_MIN_PX` they keep their full shape, below it they are drawn
 * coarse, below `CROWN_MIN_PX` not at all. A crown behind the camera stays
 * coarse; its shadow can still fall into view.
 *
 * @returns what the crowns draw now, or null when the split did not change
 */
export function updateLatheCrownDetail(
  scene: THREE.Object3D,
  view: CrownDetailView
): Pick<FactoryStats, "triangles" | "drawCalls"> | null {
  const groups = groupsByScene.get(scene);
  if (!groups || groups.length === 0) return null;
  const e = view.projection.elements;
  const halfWidth = view.width / 2;
  const halfHeight = view.height / 2;
  let changed = false;

  for (const group of groups) {
    const near = new Int32Array(group.count);
    const far = new Int32Array(group.count);
    let nearCount = 0;
    let farCount = 0;
    const { spheres } = group;
    for (let i = 0; i < group.count; i++) {
      const x = spheres[i * 4];
      const y = spheres[i * 4 + 1];
      const z = spheres[i * 4 + 2];
      const radius = spheres[i * 4 + 3];
      const w = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (w <= 1e-9) {
        far[farCount++] = i;
        continue;
      }
      // How fast the projected point moves per metre, the most in any
      // direction: times the radius, how far the crown reaches on screen.
      const ndcX = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w;
      const ndcY = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
      const gx = Math.hypot(e[0] - ndcX * e[3], e[4] - ndcX * e[7], e[8] - ndcX * e[11]);
      const gy = Math.hypot(e[1] - ndcY * e[3], e[5] - ndcY * e[7], e[9] - ndcY * e[11]);
      const widthPx = (2 * radius * Math.max(gx * halfWidth, gy * halfHeight)) / w;
      if (widthPx >= FULL_CROWN_MIN_PX) near[nearCount++] = i;
      else if (widthPx >= CROWN_MIN_PX) far[farCount++] = i;
    }

    const same =
      nearCount === group.nearCount &&
      farCount === group.farCount &&
      near.subarray(0, nearCount).every((v, k) => v === group.near[k]) &&
      far.subarray(0, farCount).every((v, k) => v === group.far[k]);
    if (same) continue;
    group.near = near;
    group.nearCount = nearCount;
    group.far = far;
    group.farCount = farCount;
    writeGroup(group);
    changed = true;
  }
  return changed ? drawnStats(groups) : null;
}

/**
 * Build instanced meshes per type: crown and trunk in full, and the same in a
 * coarse shape for crowns a few pixels wide. All crowns start full; see
 * `updateLatheCrownDetail` for the split. Removes previous InstancedMesh
 * objects from the scene first.
 */
export function buildLatheInstances(
  features: MappedFeature[],
  scene: THREE.Scene,
  originMerc: MercatorCoordinate,
  mScale: number,
  config: Carma3dConfig
): FactoryStats {
  // Remove old InstancedMesh objects (keep building meshes)
  const toRemove = scene.children.filter(
    (c): c is THREE.InstancedMesh =>
      (c as THREE.InstancedMesh).isInstancedMesh === true &&
      !(c as THREE.InstancedMesh).userData.isBuilding,
  );
  for (const m of toRemove) {
    m.geometry.dispose();
    if (Array.isArray(m.material)) {
      m.material.forEach((mat) => mat.dispose());
    } else {
      m.material.dispose();
    }
    scene.remove(m);
  }
  groupsByScene.delete(scene);

  if (features.length === 0) {
    return { treeCount: 0, triangles: 0, drawCalls: 0 };
  }

  // Build prototypes per type
  const prototypes = new Map<string, Prototype>();
  for (const [typeName, entry] of Object.entries(config.typeMap!)) {
    prototypes.set(typeName, buildPrototype(entry));
  }

  // Group features by type
  const featureGroups = new Map<string, MappedFeature[]>();
  for (const f of features) {
    const arr = featureGroups.get(f.type) ?? [];
    arr.push(f);
    featureGroups.set(f.type, arr);
  }

  const dummy = new THREE.Object3D();
  const groups: LatheCrownGroup[] = [];

  const instancedMesh = (
    name: string,
    geometry: THREE.BufferGeometry,
    count: number
  ): THREE.InstancedMesh => {
    const material = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      flatShading: true,
      depthWrite: true,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(count * 3),
      3
    );
    mesh.frustumCulled = false;
    return mesh;
  };

  for (const [typeName, feats] of featureGroups) {
    if (feats.length === 0) continue;
    const proto = prototypes.get(typeName);
    if (!proto) continue;
    const entry = config.typeMap![typeName];
    if (!entry) continue;

    const count = feats.length;
    const matrices = new Float32Array(count * 16);
    const crownColors = new Float32Array(count * 3);
    const crownLightness = new Float32Array(count);
    const trunkColors = new Float32Array(count * 3);
    const spheres = new Float32Array(count * 4);
    const crownMid =
      proto.baseHeight * entry.trunkFrac +
      (proto.baseHeight * (1 - entry.trunkFrac)) / 2;

    for (let i = 0; i < count; i++) {
      const feat = feats[i];

      const treeMerc = MercatorCoordinate.fromLngLat(
        [feat.lng, feat.lat],
        feat.elevation
      );
      const dxMeters = (treeMerc.x - originMerc.x) / mScale;
      const dyMeters = (treeMerc.y - originMerc.y) / mScale;
      const dzMeters = (treeMerc.z - originMerc.z) / mScale;

      const sx = feat.diameterVar;
      const sy = feat.heightVar;
      const sz = feat.diameterVar;

      dummy.position.set(dxMeters, dzMeters, dyMeters);
      dummy.scale.set(sx, sy, sz);
      dummy.rotation.set(0, feat.rotation, 0);
      dummy.updateMatrix();
      dummy.matrix.toArray(matrices, i * 16);

      spheres[i * 4] = dxMeters;
      spheres[i * 4 + 1] = dzMeters + crownMid * sy;
      spheres[i * 4 + 2] = dyMeters;
      spheres[i * 4 + 3] = proto.baseRadius * sx;

      // Crown color: use mapped color if available, else type default
      const baseColor = feat.color ?? entry.defaultColor;
      const cc = new THREE.Color(baseColor);
      crownLightness[i] = randomCrownLightness();
      cc.offsetHSL(0, 0, crownLightness[i]);
      crownColors.set([cc.r, cc.g, cc.b], i * 3);

      const tc = new THREE.Color(
        config.trunkColors![
          Math.floor(Math.random() * config.trunkColors!.length)
        ]
      );
      tc.offsetHSL(0, 0, Math.random() * 0.04 - 0.02);
      trunkColors.set([tc.r, tc.g, tc.b], i * 3);
    }

    const all = new Int32Array(count);
    for (let i = 0; i < count; i++) all[i] = i;
    const group: LatheCrownGroup = {
      count,
      matrices,
      crownColors,
      trunkColors,
      sourceIndices: feats.map((f) => f._sourceIndex),
      spheres,
      full: instancedMesh(`crown-${typeName}`, proto.crown, count),
      trunk: instancedMesh(`trunk-${typeName}`, proto.trunk, count),
      coarse: instancedMesh(`crown-coarse-${typeName}`, proto.coarseCrown, count),
      coarseTrunk: instancedMesh(
        `trunk-coarse-${typeName}`,
        proto.coarseTrunk,
        count
      ),
      near: all,
      nearCount: count,
      far: new Int32Array(count),
      farCount: 0,
    };
    writeGroup(group);
    rememberCrownColors(group.full, {
      sourceIndices: group.sourceIndices,
      defaultColors: new Array<string>(count).fill(entry.defaultColor),
      lightness: crownLightness,
      colors: crownColors,
      commit: () => writeGroup(group, true),
    });

    scene.add(group.full, group.trunk, group.coarse, group.coarseTrunk);
    groups.push(group);
  }
  groupsByScene.set(scene, groups);

  return { treeCount: features.length, ...drawnStats(groups) };
}
