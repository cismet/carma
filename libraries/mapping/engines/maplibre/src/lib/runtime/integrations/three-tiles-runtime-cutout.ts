import type { Tile } from "3d-tiles-renderer/core";
import * as THREE from "three";

import { readOrientedTileBounds } from "./three-tiles-bounds";
import type { ThreeTilesRuntimeState } from "./three-tiles-runtime-context";
import type { RuntimeTile } from "./three-tiles-runtime-types";

/**
 * One side of a polygon a tileset keeps; the other side is not drawn and not
 * picked. Two meshes that overlap meet along the polygon when one keeps the
 * inside and the other the outside of the same polygon.
 */
export interface TilesetCutout {
  /**
   * GeoJSON in WGS84 lon/lat: a Polygon, MultiPolygon, Feature or
   * FeatureCollection of those. Several files count as one area.
   */
  url: string | readonly string[];
  keep: "inside" | "outside";
  /**
   * Metres the kept side reaches across the polygon edge. Two meshes cut
   * along one polygon rarely share the exact edge height; an overlap hides
   * the crack where the other mesh ends a little early.
   */
  overlap?: number;
}

export const CUTOUT_MODE = { OFF: 0, KEEP_INSIDE: 1, KEEP_OUTSIDE: 2 } as const;

export type ThreeTilesCutoutUniforms = {
  uCutoutMode: { value: number };
  /** scene position -> mask texture uv */
  uCutoutMatrix: { value: THREE.Matrix4 };
  tCutout: { value: THREE.Texture | null };
};

export const createCutoutUniforms = (): ThreeTilesCutoutUniforms => ({
  uCutoutMode: { value: CUTOUT_MODE.OFF },
  uCutoutMatrix: { value: new THREE.Matrix4() },
  tCutout: { value: null },
});

/** Declarations for the fragment shader's `#include <common>`. */
export const CUTOUT_FRAGMENT_PARS_GLSL = `uniform float uCutoutMode;
uniform mat4 uCutoutMatrix;
uniform sampler2D tCutout;`;

/**
 * Drops the fragment on the side the tileset does not keep. Needs the
 * `vProjWorld` varying of the projection patch. The mask is an antialiased
 * texture of the kept side (overlap included); the 0.5 threshold of its
 * bilinear sample puts the edge between texels. Beyond the mask's extent the
 * mode decides: keeping the inside drops everything there.
 */
export const CUTOUT_FRAGMENT_GLSL = `if (uCutoutMode > 0.5) {
  vec2 cutoutUv = (uCutoutMatrix * vec4(vProjWorld, 1.0)).xy;
  float cutoutKept = uCutoutMode < 1.5 ? 0.0 : 1.0;
  if (cutoutUv.x >= 0.0 && cutoutUv.x <= 1.0 && cutoutUv.y >= 0.0 && cutoutUv.y <= 1.0) {
    cutoutKept = step(0.5, texture2D(tCutout, cutoutUv).r);
  }
  if (cutoutKept < 0.5) discard;
}`;

/**
 * Depth material for the shadow maps of a cut tileset: what the cutout does
 * not draw must not throw a shadow either. Three's own depth material knows
 * nothing of the cutout.
 */
export const createCutoutDepthMaterial = (
  uniforms: ThreeTilesCutoutUniforms
): THREE.MeshDepthMaterial => {
  const material = new THREE.MeshDepthMaterial();
  material.name = "tileset-cutout-shadow";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vProjWorld;"
      )
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvProjWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vProjWorld;\n${CUTOUT_FRAGMENT_PARS_GLSL}`
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>\n${CUTOUT_FRAGMENT_GLSL}`
      );
  };
  material.customProgramCacheKey = () => "carma-cutout-depth-v1";
  return material;
};

/** Longer side of the mask texture in texels. */
const MASK_SIZE = 4096;
/** Share of the polygon's extent left empty around it in the mask. */
const MASK_MARGIN = 0.02;

const WGS84_A = 6378137;
const WGS84_E2 = 6.69437999014e-3;

const ecefFromLonLat = (lon: number, lat: number): THREE.Vector3 => {
  const lambda = THREE.MathUtils.degToRad(lon);
  const phi = THREE.MathUtils.degToRad(lat);
  const sinPhi = Math.sin(phi);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  return new THREE.Vector3(
    n * Math.cos(phi) * Math.cos(lambda),
    n * Math.cos(phi) * Math.sin(lambda),
    n * (1 - WGS84_E2) * sinPhi
  );
};

/** ECEF -> east/north/up metres at an origin on the ellipsoid. */
const enuFromEcefAt = (lon: number, lat: number): THREE.Matrix4 => {
  const lambda = THREE.MathUtils.degToRad(lon);
  const phi = THREE.MathUtils.degToRad(lat);
  const east = new THREE.Vector3(-Math.sin(lambda), Math.cos(lambda), 0);
  const north = new THREE.Vector3(
    -Math.sin(phi) * Math.cos(lambda),
    -Math.sin(phi) * Math.sin(lambda),
    Math.cos(phi)
  );
  const up = new THREE.Vector3(
    Math.cos(phi) * Math.cos(lambda),
    Math.cos(phi) * Math.sin(lambda),
    Math.sin(phi)
  );
  const rotation = new THREE.Matrix4().makeBasis(east, north, up).transpose();
  const origin = ecefFromLonLat(lon, lat).applyMatrix4(rotation);
  return rotation.setPosition(-origin.x, -origin.y, -origin.z);
};

type Ring = Array<[number, number]>;

type CutoutMask = {
  texture: THREE.Texture;
  /** ECEF -> mask uv (x, y) */
  uvFromEcef: THREE.Matrix4;
  width: number;
  height: number;
  /** the texture's texels, 255 = kept */
  kept: Uint8Array;
  /**
   * Coarse cells of `COARSE_CELL` texels, 1 where every texel of the cell
   * (and its border) is cut away. Lets the traversal drop whole tiles.
   */
  coarseCut: Uint8Array;
  coarseWidth: number;
  coarseHeight: number;
  /** whether everything beyond the mask's extent is kept */
  keptBeyond: boolean;
};

/** Texels per side of a coarse cell of the tile test. */
const COARSE_CELL = 16;

const readPolygons = (geojson: unknown): number[][][][] => {
  const node = geojson as {
    type?: string;
    coordinates?: unknown;
    geometry?: unknown;
    features?: unknown[];
  };
  switch (node?.type) {
    case "FeatureCollection":
      return (node.features ?? []).flatMap(readPolygons);
    case "Feature":
      return readPolygons(node.geometry);
    case "Polygon":
      return [node.coordinates as number[][][]];
    case "MultiPolygon":
      return node.coordinates as number[][][][];
    default:
      return [];
  }
};

const buildMask = (
  geojsons: readonly unknown[],
  keep: TilesetCutout["keep"],
  overlap: number
): CutoutMask | null => {
  const lonLatAreas = geojsons
    .map((geojson) =>
      readPolygons(geojson)
        .flat()
        .filter((ring) => ring.length >= 3)
    )
    .filter((area) => area.length > 0);
  if (lonLatAreas.length === 0) return null;

  let lonSum = 0;
  let latSum = 0;
  let count = 0;
  for (const ring of lonLatAreas.flat()) {
    for (const [lon, lat] of ring) {
      lonSum += lon;
      latSum += lat;
      count++;
    }
  }
  const enuFromEcef = enuFromEcefAt(lonSum / count, latSum / count);
  const areas: Ring[][] = lonLatAreas.map((area) =>
    area.map((ring) =>
      ring.map(([lon, lat]) => {
        const enu = ecefFromLonLat(lon, lat).applyMatrix4(enuFromEcef);
        return [enu.x, enu.y];
      })
    )
  );

  let minE = Infinity;
  let minN = Infinity;
  let maxE = -Infinity;
  let maxN = -Infinity;
  for (const ring of areas.flat()) {
    for (const [e, n] of ring) {
      minE = Math.min(minE, e);
      maxE = Math.max(maxE, e);
      minN = Math.min(minN, n);
      maxN = Math.max(maxN, n);
    }
  }
  const margin =
    Math.max(maxE - minE, maxN - minN) * MASK_MARGIN + Math.max(0, overlap);
  minE -= margin;
  minN -= margin;
  maxE += margin;
  maxN += margin;
  const spanE = maxE - minE;
  const spanN = maxN - minN;
  const scale = MASK_SIZE / Math.max(spanE, spanN);
  const width = Math.max(1, Math.round(spanE * scale));
  const height = Math.max(1, Math.round(spanN * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  // the mask stores the kept side as white
  const keptInside = keep === "inside";
  context.fillStyle = keptInside ? "#000" : "#fff";
  context.fillRect(0, 0, width, height);
  // one path per file: where two files overlap, an even-odd fill of all rings
  // at once would leave a hole
  for (const area of areas) {
    context.beginPath();
    for (const ring of area) {
      ring.forEach(([e, n], index) => {
        const x = ((e - minE) / spanE) * width;
        const y = (1 - (n - minN) / spanN) * height;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.closePath();
    }
    context.fillStyle = keptInside ? "#fff" : "#000";
    context.fill("evenodd");
    if (overlap > 0) {
      // a stroke centred on the edge reaches `overlap` into the cut side
      context.strokeStyle = "#fff";
      context.lineWidth = 2 * overlap * scale;
      context.lineJoin = "round";
      context.stroke();
    }
  }

  // one channel is enough; RGBA would take four times the GPU memory
  const rgba = context.getImageData(0, 0, width, height).data;
  const kept = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) {
    // the canvas runs north to south, the texture's v south to north
    const source = (height - 1 - row) * width;
    const target = row * width;
    for (let column = 0; column < width; column++) {
      kept[target + column] = rgba[(source + column) * 4];
    }
  }
  canvas.width = 0;
  canvas.height = 0;

  // a cell counts as cut only if its texels and the ring of texels around
  // it are cut, so bilinear sampling at the cell border cannot reach a kept
  // texel either
  const coarseWidth = Math.ceil(width / COARSE_CELL);
  const coarseHeight = Math.ceil(height / COARSE_CELL);
  const coarseCut = new Uint8Array(coarseWidth * coarseHeight);
  for (let cy = 0; cy < coarseHeight; cy++) {
    for (let cx = 0; cx < coarseWidth; cx++) {
      const x0 = Math.max(0, cx * COARSE_CELL - 1);
      const y0 = Math.max(0, cy * COARSE_CELL - 1);
      const x1 = Math.min(width, (cx + 1) * COARSE_CELL + 1);
      const y1 = Math.min(height, (cy + 1) * COARSE_CELL + 1);
      let cut = 1;
      for (let y = y0; y < y1 && cut; y++) {
        for (let x = x0; x < x1; x++) {
          if (kept[y * width + x] !== 0) {
            cut = 0;
            break;
          }
        }
      }
      coarseCut[cy * coarseWidth + cx] = cut;
    }
  }

  const texture = new THREE.DataTexture(
    kept,
    width,
    height,
    THREE.RedFormat,
    THREE.UnsignedByteType
  );
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;

  const uvFromEnu = new THREE.Matrix4().set(
    1 / spanE,
    0,
    0,
    -minE / spanE,
    0,
    1 / spanN,
    0,
    -minN / spanN,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    1
  );
  return {
    texture,
    uvFromEcef: uvFromEnu.multiply(enuFromEcef),
    width,
    height,
    kept,
    coarseCut,
    coarseWidth,
    coarseHeight,
    keptBeyond: !keptInside,
  };
};

/**
 * One polygon per URL and one mask per URL, side and overlap, shared by every
 * tileset cut that way; they live as long as the page, which for a city
 * footprint is a few megabytes at most.
 */
const polygons = new Map<string, Promise<unknown>>();
const masks = new Map<string, Promise<CutoutMask | null>>();

const loadPolygon = (url: string): Promise<unknown> => {
  let polygon = polygons.get(url);
  if (!polygon) {
    polygon = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<unknown>;
    });
    polygons.set(url, polygon);
  }
  return polygon;
};

const urlsOf = ({ url }: TilesetCutout): readonly string[] =>
  typeof url === "string" ? [url] : url;

const maskKey = (cutout: TilesetCutout): string =>
  `${cutout.keep}|${cutout.overlap ?? 0}|${urlsOf(cutout).join(" ")}`;

const loadMask = (cutout: TilesetCutout): Promise<CutoutMask | null> => {
  const key = maskKey(cutout);
  let mask = masks.get(key);
  if (!mask) {
    // a file that does not load leaves the others in force; the next cutout
    // that asks for it tries again
    mask = Promise.all(
      urlsOf(cutout).map((url) =>
        loadPolygon(url).catch((error: unknown) => {
          console.warn("[tiles3d-cutout] polygon not loaded", { url, error });
          polygons.delete(url);
          masks.delete(key);
          return null;
        })
      )
    ).then((geojsons) =>
      buildMask(geojsons, cutout.keep, Math.max(0, cutout.overlap ?? 0))
    );
    masks.set(key, mask);
  }
  return mask;
};

/** Bilinear sample of the kept side at a mask uv, as the shader does it. */
const isKeptAt = (mask: CutoutMask, u: number, v: number): boolean => {
  if (u < 0 || u > 1 || v < 0 || v > 1) return mask.keptBeyond;
  const x = Math.min(Math.max(u * mask.width - 0.5, 0), mask.width - 1);
  const y = Math.min(Math.max(v * mask.height - 0.5, 0), mask.height - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, mask.width - 1);
  const y1 = Math.min(y0 + 1, mask.height - 1);
  const fx = x - x0;
  const fy = y - y0;
  const at = (px: number, py: number) => mask.kept[py * mask.width + px];
  const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
  const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
  return top * (1 - fy) + bottom * fy >= 127.5;
};

/** Whether every point of a uv rectangle lies on the cut side. */
const isUvRectCut = (
  mask: CutoutMask,
  minU: number,
  minV: number,
  maxU: number,
  maxV: number
): boolean => {
  if (minU < 0 || minV < 0 || maxU > 1 || maxV > 1) {
    if (mask.keptBeyond) return false;
  }
  const cx0 = Math.floor((Math.max(minU, 0) * mask.width) / COARSE_CELL);
  const cy0 = Math.floor((Math.max(minV, 0) * mask.height) / COARSE_CELL);
  const cx1 = Math.floor((Math.min(maxU, 1) * mask.width) / COARSE_CELL);
  const cy1 = Math.floor((Math.min(maxV, 1) * mask.height) / COARSE_CELL);
  if (cx1 < cx0 || cy1 < cy0) return true; // wholly beyond, not kept there
  for (let cy = cy0; cy <= Math.min(cy1, mask.coarseHeight - 1); cy++) {
    for (let cx = cx0; cx <= Math.min(cx1, mask.coarseWidth - 1); cx++) {
      if (mask.coarseCut[cy * mask.coarseWidth + cx] === 0) return false;
    }
  }
  return true;
};

/**
 * The cutout of one runtime: loads the mask, keeps the shader's scene -> uv
 * matrix in step with the runtime's ECEF frame every frame, and answers
 * whether a scene point lies on the side that is not drawn.
 */
export function createThreeTilesCutout(dependencies: {
  uniforms: ThreeTilesCutoutUniforms;
  /** the group whose local space is ECEF, `tiles.group` */
  getEcefFrame: () => THREE.Object3D | null;
  requestRepaint: () => void;
  /**
   * The drawn side changed: a mask took effect or was dropped. Never called
   * from within the first `setCutout`, there is nothing to drop yet.
   */
  onMaskChanged?: () => void;
}) {
  const { uniforms } = dependencies;
  let current: TilesetCutout | null = null;
  let mask: CutoutMask | null = null;
  const ecefFromScene = new THREE.Matrix4();
  const corner = new THREE.Matrix4();
  const scratch = new THREE.Vector3();
  let cutTiles = new WeakMap<object, boolean>();
  /** bumped whenever the answers of `isBoxCutAway` may change */
  let revision = 0;

  const setCutout = (cutout: TilesetCutout | null | undefined) => {
    const next = cutout ?? null;
    if ((current && maskKey(current)) === (next && maskKey(next))) return;
    current = next;
    const dropped = mask !== null;
    mask = null;
    cutTiles = new WeakMap();
    revision++;
    uniforms.uCutoutMode.value = CUTOUT_MODE.OFF;
    uniforms.tCutout.value = null;
    dependencies.requestRepaint();
    if (dropped) dependencies.onMaskChanged?.();
    if (!next) return;
    void loadMask(next).then((loaded) => {
      if (current !== next || !loaded) return;
      mask = loaded;
      cutTiles = new WeakMap();
      revision++;
      uniforms.tCutout.value = loaded.texture;
      uniforms.uCutoutMode.value =
        next.keep === "inside"
          ? CUTOUT_MODE.KEEP_INSIDE
          : CUTOUT_MODE.KEEP_OUTSIDE;
      sync();
      dependencies.requestRepaint();
      dependencies.onMaskChanged?.();
    });
  };

  /** Once per frame, after the runtime has placed its ECEF frame. */
  const sync = () => {
    if (!mask) return;
    const frame = dependencies.getEcefFrame();
    if (!frame) return;
    frame.updateWorldMatrix(true, false);
    ecefFromScene.copy(frame.matrixWorld).invert();
    uniforms.uCutoutMatrix.value.multiplyMatrices(
      mask.uvFromEcef,
      ecefFromScene
    );
  };

  /** Whether a point in scene space lies on the side that is not drawn. */
  const isCutAway = (scenePoint: THREE.Vector3): boolean => {
    if (!mask || !current) return false;
    const frame = dependencies.getEcefFrame();
    if (!frame) return false;
    scratch
      .copy(scenePoint)
      .applyMatrix4(ecefFromScene.copy(frame.matrixWorld).invert())
      .applyMatrix4(mask.uvFromEcef);
    return !isKeptAt(mask, scratch.x, scratch.y);
  };

  /**
   * Whether a tile's box, given in ECEF (the tileset's own frame) as a box
   * and its transform, lies wholly on the cut side, so the tile and its
   * children need not load. Bounds never move, so the answer is kept per
   * tile until the cutout changes.
   */
  const isBoxCutAway = (
    key: object,
    box: THREE.Box3,
    boxToEcef: THREE.Matrix4
  ): boolean => {
    if (!mask || box.isEmpty()) return false;
    const known = cutTiles.get(key);
    if (known !== undefined) return known;
    corner.multiplyMatrices(mask.uvFromEcef, boxToEcef);
    let minU = Infinity;
    let minV = Infinity;
    let maxU = -Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < 8; i++) {
      scratch
        .set(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z
        )
        .applyMatrix4(corner);
      minU = Math.min(minU, scratch.x);
      maxU = Math.max(maxU, scratch.x);
      minV = Math.min(minV, scratch.y);
      maxV = Math.max(maxV, scratch.y);
    }
    const cut = isUvRectCut(mask, minU, minV, maxU, maxV);
    cutTiles.set(key, cut);
    return cut;
  };

  return {
    setCutout,
    sync,
    isCutAway,
    isBoxCutAway,
    getRevision: () => revision,
    isActive: () => mask !== null,
  };
}

/**
 * Whether a tile lies wholly on the cut side of its tileset's cutout. Such a
 * tile and its children are never drawn, so loading and view readiness both
 * treat it as out of view. Answers are kept until the cutout changes.
 */
export const createTileCutAwayQuery = (
  runtimeState: Pick<ThreeTilesRuntimeState, "cutoutTiles">
) => {
  const box = new THREE.Box3();
  const boxToEcef = new THREE.Matrix4();
  let answers = new WeakMap<Tile, boolean>();
  let revision = runtimeState.cutoutTiles.getRevision();
  return (tile: Tile): boolean => {
    const { isActive, isBoxCutAway, getRevision } = runtimeState.cutoutTiles;
    if (!isActive() || !isBoxCutAway) return false;
    if (revision !== getRevision()) {
      revision = getRevision();
      answers = new WeakMap();
    }
    const known = answers.get(tile);
    if (known !== undefined) return known;
    const bounds = (tile as RuntimeTile).engineData?.boundingVolume;
    if (!bounds?.getAABB) return false;
    readOrientedTileBounds(bounds, box, boxToEcef);
    const cut = isBoxCutAway(tile, box, boxToEcef);
    answers.set(tile, cut);
    return cut;
  };
};
