import * as THREE from "three";

/**
 * What a factory keeps so its crowns can be repainted without building them
 * again. One entry per crown in `sourceIndices`, `defaultColors` and
 * `lightness`.
 */
export interface CrownColorRecord {
  /** index of the crown's feature in the layer's source features */
  sourceIndices: ArrayLike<number>;
  /** the colour of the crown's type, for a feature that carries none */
  defaultColors: readonly string[];
  /** the lightness offset the crown was built with, so it keeps its shade */
  lightness: Float32Array;
  /**
   * Where the colours go: one rgb triple per crown, or, with `vertexRanges`,
   * one per vertex.
   */
  colors: Float32Array;
  /**
   * Merged meshes only: the crown's vertices in `colors`. The last one is the
   * underside centre, drawn darker (`CROWN_UNDERSIDE_SHADE`).
   */
  vertexRanges?: readonly { vertexStart: number; vertexEnd: number }[];
  /** Hands the written colours on to the meshes that draw them. */
  commit(): void;
}

/** How much darker a merged crown's underside centre is than its sides. */
export const CROWN_UNDERSIDE_SHADE = 0.7;

// Not in userData: three copies userData through JSON on every clone, and the
// shadow simulation clones the crown meshes whenever the layer changes.
const records = new WeakMap<THREE.Object3D, CrownColorRecord>();

/** Ties a record to one mesh of the crowns it describes, found by traversal. */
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
  const found: CrownColorRecord[] = [];
  root.traverse((object) => {
    const record = records.get(object);
    if (record) found.push(record);
  });

  let repainted = 0;
  for (const record of found) {
    const { colors, vertexRanges } = record;
    const count = record.lightness.length;
    for (let i = 0; i < count; i++) {
      shade
        .copy(base(colorOf(record.sourceIndices[i]) ?? record.defaultColors[i]))
        .offsetHSL(0, 0, record.lightness[i]);
      if (!vertexRanges) {
        colors[i * 3] = shade.r;
        colors[i * 3 + 1] = shade.g;
        colors[i * 3 + 2] = shade.b;
        continue;
      }
      const { vertexStart, vertexEnd } = vertexRanges[i];
      const underside = vertexEnd - 1;
      for (let v = vertexStart; v < vertexEnd; v++) {
        const factor = v === underside ? CROWN_UNDERSIDE_SHADE : 1;
        colors[v * 3] = shade.r * factor;
        colors[v * 3 + 1] = shade.g * factor;
        colors[v * 3 + 2] = shade.b * factor;
      }
    }
    record.commit();
    repainted += count;
  }
  return repainted;
};
