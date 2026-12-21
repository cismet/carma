/**
 * LAYER LAB (throwaway): the highest point inside an area, read from the
 * drawn photo mesh (Thorsten 17.12.: lid height from "what you see", not the
 * NRW surface model, which put a 31 m tree belt where the mesh shows none).
 *
 * Per area one picture straight down onto the loaded mesh tiles: an
 * orthographic camera over the area's box, every tile drawn with a material
 * that writes its height (centimetres, 24 bit) into the colour, read back,
 * maximum over the pixels whose centre lies inside the area. Ground for
 * "how tall above ground" is MapLibre's terrain on a coarse node grid,
 * bilinear in between, read through `createGroundSampler` (fast; the
 * public `queryTerrainElevation` froze the page with thousands of calls).
 *
 * Only tiles loaded around the view count: a body far from the view sees the
 * coarse tiles there, or none (then it keeps the fixed height). An answer is
 * kept until the set of loaded tiles changes.
 */
import * as THREE from "three";
import type { Map as MaplibreMap } from "maplibre-gl";
import {
  getSharedThreeSceneLayer,
  getSharedThreeSurfaceRuntimes,
} from "@carma-mapping/engines/maplibre";
import type { SurfacePeak } from "./surfacePeaks";
import { createGroundSampler } from "./groundSampler";

type LngLatPair = [number, number];

const METRES_PER_PX = 0.5;
const MAX_PX = 2048;
// ground nodes per axis at most; between them bilinear
const MAX_GROUND_NODES = 160;
const MIN_GROUND_STEP_PX = 4;
const TOP_ALTITUDE_M = 9000;
const BOTTOM_ALTITUDE_M = -1000;

const vertexShader = /* glsl */ `
varying float vY;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vY = world.y;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

// altitude + 1000 m in centimetres, 24 bit over r, g, b; alpha marks a hit
const fragmentShader = /* glsl */ `
uniform float uY0;
uniform float uUpm;
varying float vY;
void main() {
  float cm = floor(((vY - uY0) / uUpm + 1000.0) * 100.0 + 0.5);
  cm = clamp(cm, 0.0, 16777215.0);
  float r = floor(cm / 65536.0);
  float g = floor((cm - r * 65536.0) / 256.0);
  float b = cm - r * 65536.0 - g * 256.0;
  gl_FragColor = vec4(r, g, b, 255.0) / 255.0;
}`;

const decode = (pixels: Uint8Array, index: number) =>
  (pixels[index] * 65536 + pixels[index + 1] * 256 + pixels[index + 2]) / 100 - 1000;

export const createMeshPeaks = (map: MaplibreMap) => {
  const peaks = new Map<string, { signature: string; peak: SurfacePeak | null }>();
  let target: THREE.WebGLRenderTarget | null = null;
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { uY0: { value: 0 }, uUpm: { value: 1 } },
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
  });
  const camera = new THREE.OrthographicCamera();

  const runtimes = () =>
    getSharedThreeSurfaceRuntimes(map).filter((runtime) => !runtime.getDrawnElevation);

  /** names the set of loaded mesh tiles; changes when tiles come or go */
  const signature = () => {
    let count = 0;
    let ids = 0;
    for (const runtime of runtimes()) {
      runtime.root.traverseVisible((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        count++;
        ids += mesh.geometry.id;
      });
    }
    return `${count}:${ids}`;
  };

  /** heights of the mesh straight down over a scene box, null without a renderer */
  const renderHeights = (
    box: { x0: number; z1: number; px: number; width: number; height: number },
    y0: number,
    upm: number
  ): Uint8Array | null => {
    const layer = getSharedThreeSceneLayer(map);
    const renderer = layer?.getRenderer();
    if (!layer || !renderer || !layer.runIdleRender) return null;
    if (!target) {
      target = new THREE.WebGLRenderTarget(MAX_PX, MAX_PX, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        generateMipmaps: false,
        depthBuffer: true,
      });
    }
    const renderTarget = target;
    const { x0, z1, px, width, height } = box;
    const halfW = (width * px) / 2;
    const halfH = (height * px) / 2;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.near = 0;
    camera.far = (TOP_ALTITUDE_M - BOTTOM_ALTITUDE_M) * upm;
    camera.up.set(0, 0, -1);
    camera.position.set(x0 + halfW, y0 + TOP_ALTITUDE_M * upm, z1 - halfH);
    camera.lookAt(x0 + halfW, y0, z1 - halfH);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    material.uniforms.uY0.value = y0;
    material.uniforms.uUpm.value = upm;

    const roots = runtimes().map((runtime) => runtime.root);
    let pixels: Uint8Array | null = null;
    const ran = layer.runIdleRender(() => {
      const gl = renderer.getContext();
      const hostFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      const hostDepthRange = gl.getParameter(gl.DEPTH_RANGE) as Float32Array;
      const previousTarget = renderer.getRenderTarget();
      const previousClipping = renderer.clippingPlanes;
      const previousViewport = new THREE.Vector4();
      const previousScissor = new THREE.Vector4();
      renderer.getViewport(previousViewport);
      renderer.getScissor(previousScissor);
      const previousScissorTest = renderer.getScissorTest();
      const previousClearColor = new THREE.Color();
      renderer.getClearColor(previousClearColor);
      const previousClearAlpha = renderer.getClearAlpha();
      const previousAutoClear = renderer.autoClear;
      const swapped: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
      const hidden: THREE.Object3D[] = [];
      try {
        for (const root of roots) {
          root.traverseVisible((object) => {
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh) {
              swapped.push([mesh, mesh.material]);
              mesh.material = material;
            } else if ((object as { geometry?: unknown }).geometry) {
              // points or lines would write their own colours
              hidden.push(object);
            }
          });
        }
        for (const object of hidden) object.visible = false;
        renderer.clippingPlanes = [];
        renderer.resetState();
        renderer.setRenderTarget(renderTarget);
        renderer.setViewport(0, 0, width, height);
        renderer.setScissor(0, 0, width, height);
        renderer.setScissorTest(true);
        renderer.setClearColor(0x000000, 0);
        renderer.autoClear = false;
        gl.depthRange(0, 1);
        renderer.clear(true, true, false);
        for (const root of roots) renderer.render(root, camera);
        const read = new Uint8Array(width * height * 4);
        renderer.readRenderTargetPixels(renderTarget, 0, 0, width, height, read);
        pixels = read;
      } finally {
        for (const [mesh, original] of swapped) mesh.material = original;
        for (const object of hidden) object.visible = true;
        renderer.clippingPlanes = previousClipping;
        renderer.autoClear = previousAutoClear;
        renderer.setRenderTarget(previousTarget);
        renderer.setViewport(previousViewport);
        renderer.setScissor(previousScissor);
        renderer.setScissorTest(previousScissorTest);
        renderer.setClearColor(previousClearColor, previousClearAlpha);
        renderer.resetState();
        gl.bindFramebuffer(gl.FRAMEBUFFER, hostFramebuffer);
        gl.depthRange(hostDepthRange[0], hostDepthRange[1]);
      }
    });
    return ran ? pixels : null;
  };

  const compute = (polygons: LngLatPair[][][]): SurfacePeak | null => {
    const layer = getSharedThreeSceneLayer(map);
    if (!layer) return null;
    const rings: Array<Array<[number, number]>> = [];
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    let sumLng = 0;
    let sumLat = 0;
    let n = 0;
    const scratch = new THREE.Vector3();
    for (const polygon of polygons) {
      for (const ring of polygon) {
        const out: Array<[number, number]> = [];
        for (const [lng, lat] of ring) {
          const p = layer.projectLngLatToScene([lng, lat], 0, scratch);
          if (!p) return null;
          out.push([p.x, p.z]);
          if (p.x < x0) x0 = p.x;
          if (p.x > x1) x1 = p.x;
          if (p.z < z0) z0 = p.z;
          if (p.z > z1) z1 = p.z;
          sumLng += lng;
          sumLat += lat;
          n++;
        }
        rings.push(out);
      }
    }
    if (!n) return null;
    const centre: LngLatPair = [sumLng / n, sumLat / n];
    const g0 = layer.projectLngLatToScene(centre, 0);
    const g1 = layer.projectLngLatToScene(centre, 1);
    if (!g0 || !g1) return null;
    const upm = g1.y - g0.y;
    if (!(upm > 0)) return null;
    const y0 = g0.y;

    const span = Math.max(x1 - x0, z1 - z0, upm);
    const px = Math.max(METRES_PER_PX * upm, span / (MAX_PX - 2));
    // one pixel of margin around the box
    x0 -= px;
    z1 += px;
    const width = Math.min(MAX_PX, Math.ceil((x1 - x0) / px) + 2);
    const height = Math.min(MAX_PX, Math.ceil((z1 - z0) / px) + 2);
    const pixels = renderHeights({ x0, z1, px, width, height }, y0, upm);
    if (!pixels) return null;
    const ground = createGroundSampler(map);

    const sceneAt = (col: number, row: number): [number, number, number] => [
      x0 + col * px,
      y0,
      z1 - row * px,
    ];
    // MapLibre ground on nodes every `step` pixels, filled on demand
    const step = Math.max(MIN_GROUND_STEP_PX, Math.ceil(Math.max(width, height) / MAX_GROUND_NODES));
    const nodesX = Math.ceil(width / step) + 1;
    const nodesY = Math.ceil(height / step) + 1;
    const nodes = new Float64Array(nodesX * nodesY).fill(Number.NaN);
    const known = new Uint8Array(nodesX * nodesY);
    const node = (i: number, j: number) => {
      const k = j * nodesX + i;
      if (!known[k]) {
        known[k] = 1;
        const lngLat = layer.projectSceneToLngLat(sceneAt(i * step, j * step));
        const g = lngLat ? ground(lngLat[0], lngLat[1]) : null;
        nodes[k] = g ?? Number.NaN;
      }
      return nodes[k];
    };
    const groundAt = (col: number, row: number) => {
      const fx = (col + 0.5) / step;
      const fy = (row + 0.5) / step;
      const i = Math.min(nodesX - 2, Math.floor(fx));
      const j = Math.min(nodesY - 2, Math.floor(fy));
      const tx = fx - i;
      const ty = fy - j;
      const a = node(i, j);
      const b = node(i + 1, j);
      const c = node(i, j + 1);
      const d = node(i + 1, j + 1);
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    };

    let top = -Infinity;
    let topCol = -1;
    let topRow = -1;
    let above = -Infinity;
    let aboveCol = -1;
    let aboveRow = -1;
    const pixelRings = rings.map((ring) =>
      ring.map(([x, z]) => [(x - x0) / px, (z1 - z) / px] as [number, number])
    );
    const crossings: number[] = [];
    for (let row = 0; row < height; row++) {
      const centreRow = row + 0.5;
      crossings.length = 0;
      for (const ring of pixelRings) {
        for (let i = 0; i < ring.length; i++) {
          const [pcol, prow] = ring[i];
          const [qcol, qrow] = ring[(i + 1) % ring.length];
          if (prow <= centreRow !== qrow <= centreRow) {
            crossings.push(pcol + ((centreRow - prow) / (qrow - prow)) * (qcol - pcol));
          }
        }
      }
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const from = Math.max(0, Math.ceil(crossings[k] - 0.5));
        const to = Math.min(width - 1, Math.floor(crossings[k + 1] - 0.5));
        for (let col = from; col <= to; col++) {
          const index = (row * width + col) * 4;
          if (pixels[index + 3] === 0) continue;
          const altitude = decode(pixels, index);
          if (altitude > top) {
            top = altitude;
            topCol = col;
            topRow = row;
          }
          const rise = altitude - groundAt(col, row);
          if (rise > above) {
            above = rise;
            aboveCol = col;
            aboveRow = row;
          }
        }
      }
    }
    if (topCol < 0) return null;

    const spotAt = (col: number, row: number, surface: number) => {
      const lngLat = layer.projectSceneToLngLat(sceneAt(col + 0.5, row + 0.5));
      const [lng, lat] = lngLat ?? centre;
      const g = ground(lng, lat) ?? groundAt(col, row);
      return { lng, lat, ground: g, surface };
    };
    const topSpot = spotAt(topCol, topRow, top);
    const aboveSpot = aboveCol < 0 ? null : spotAt(aboveCol, aboveRow, decode(pixels, (aboveRow * width + aboveCol) * 4));
    return {
      above: Math.max(0, aboveSpot ? aboveSpot.surface - aboveSpot.ground : 0),
      top,
      aboveSpot,
      topSpot,
    };
  };

  return {
    /** names the loaded mesh; the glass rebuilds when it changes */
    signature,
    /**
     * Peak of an area from the loaded mesh; null where no mesh lies under it.
     * Never waits: whatever is loaded now answers.
     */
    peakOf(key: string, polygons: LngLatPair[][][]): SurfacePeak | null | undefined {
      const now = signature();
      const known = peaks.get(key);
      if (known && known.signature === now) return known.peak;
      const peak = compute(polygons);
      peaks.set(key, { signature: now, peak });
      return peak;
    },
    settled(): Promise<void> {
      return Promise.resolve();
    },
    dispose() {
      target?.dispose();
      target = null;
      material.dispose();
      peaks.clear();
    },
  };
};
