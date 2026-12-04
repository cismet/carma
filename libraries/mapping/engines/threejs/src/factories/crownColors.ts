import * as THREE from "three";

/**
 * What a crown mesh keeps so its colours can be repainted without building it
 * again. One entry per crown in every array.
 */
export interface CrownColorRecord {
  /** index of the crown's feature in the layer's source features */
  sourceIndices: ArrayLike<number>;
  /** the colour of the crown's type, for a feature that carries none */
  defaultColors: readonly string[];
  /** the lightness offset the crown was built with, so it keeps its shade */
  lightness: Float32Array;
  /**
   * Merged meshes only: the crown's vertices. The last one is the underside
   * centre, drawn darker (`CROWN_UNDERSIDE_SHADE`).
   */
  vertexRanges?: readonly { vertexStart: number; vertexEnd: number }[];
}

/** How much darker a merged crown's underside centre is than its sides. */
export const CROWN_UNDERSIDE_SHADE = 0.7;

// Not in userData: three copies userData through JSON on every clone, and the
// shadow simulation clones the crown meshes whenever the layer changes.
const records = new WeakMap<THREE.Object3D, CrownColorRecord>();

export const rememberCrownColors = (
  mesh: THREE.Object3D,
  record: CrownColorRecord
): void => {
  records.set(mesh, record);
};

/** A random lightness offset for a new crown, as the factories always drew it. */
export const randomCrownLightness = (): number => Math.random() * 0.06 - 0.03;

/** Whether the scene holds crowns that `recolorCrowns` can repaint. */
export const hasRecolorableCrowns = (root: THREE.Object3D): boolean => {
  let found = false;
  root.traverse((object) => {
    if (records.has(object)) found = true;
  });
  return found;
};

/**
 * Repaints every crown under `root` that a factory remembered: the feature's
 * colour from `colorOf`, or the crown type's default where it gives none, with
 * the crown's own lightness offset. Shape, position and rotation stay.
 *
 * @returns how many crowns were repainted
 */
export const recolorCrowns = (
  root: THREE.Object3D,
  colorOf: (sourceIndex: number) => string | null
): number => {
  const parsed = new Map<string, THREE.Color>();
  const base = (hex: string): THREE.Color => {
    let color = parsed.get(hex);
    if (!color) {
      color = new THREE.Color(hex);
      parsed.set(hex, color);
    }
    return color;
  };
  const shade = new THREE.Color();
  let repainted = 0;

  root.traverse((object) => {
    const record = records.get(object);
    if (!record) return;
    const count = record.lightness.length;

    const instanced = object as THREE.InstancedMesh;
    if (instanced.isInstancedMesh) {
      const attribute = instanced.instanceColor;
      if (!attribute) return;
      for (let i = 0; i < count; i++) {
        shade
          .copy(
            base(colorOf(record.sourceIndices[i]) ?? record.defaultColors[i])
          )
          .offsetHSL(0, 0, record.lightness[i]);
        attribute.setXYZ(i, shade.r, shade.g, shade.b);
      }
      attribute.needsUpdate = true;
      repainted += count;
      return;
    }

    const mesh = object as THREE.Mesh;
    const ranges = record.vertexRanges;
    const attribute = mesh.geometry?.getAttribute("color") as
      | THREE.BufferAttribute
      | undefined;
    if (!ranges || !attribute) return;
    const colors = attribute.array as Float32Array;
    // What a highlight restores from; it must show the new colours too.
    const restore = mesh.userData["originalColors"] as Float32Array | undefined;
    for (let i = 0; i < count; i++) {
      shade
        .copy(base(colorOf(record.sourceIndices[i]) ?? record.defaultColors[i]))
        .offsetHSL(0, 0, record.lightness[i]);
      const { vertexStart, vertexEnd } = ranges[i];
      const underside = vertexEnd - 1;
      for (let v = vertexStart; v < vertexEnd; v++) {
        const factor = v === underside ? CROWN_UNDERSIDE_SHADE : 1;
        colors[v * 3] = shade.r * factor;
        colors[v * 3 + 1] = shade.g * factor;
        colors[v * 3 + 2] = shade.b * factor;
      }
    }
    restore?.set(colors);
    attribute.needsUpdate = true;
    repainted += count;
  });

  return repainted;
};
