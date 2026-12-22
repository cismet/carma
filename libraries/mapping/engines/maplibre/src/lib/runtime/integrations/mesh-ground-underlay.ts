import type { CustomLayerInterface } from "maplibre-gl";
import * as THREE from "three";
import type {
  DepthRange,
  RenderTargetDepthRangeBridge,
} from "./shared-three-scene-render-context";

export const MESH_GROUND_CAPTURE_LAYER_ID = "carma-mesh-ground-capture";

/**
 * The flat ground beneath the 3D meshes, taken in two steps so that it is
 * never projected onto a mesh and never competes with it in depth:
 *
 * 1. `captureLayer` sits right above the ground layers. It copies what
 *    MapLibre has drawn so far and empties the frame, so labels and contour
 *    lines above it are drawn and captured as if there were no ground.
 * 2. `draw` runs after Three has drawn the meshes. It puts the copy beneath what
 *    is in the frame, and only where no mesh left its depth: a half transparent
 *    mesh would otherwise show the ground's patches through its own picture.
 *
 * The shadow simulation's sky is opaque down to the horizon and below, so with
 * it on the gaps show that sky and not the ground.
 */
export const createMeshGroundUnderlay = (isPaused: () => boolean) => {
  let renderer: THREE.WebGLRenderer | null = null;
  let texture: THREE.FramebufferTexture | null = null;
  // The copy belongs to the frame it was taken in.
  let captured = false;

  const material = new THREE.ShaderMaterial({
    uniforms: { ground: { value: null } },
    vertexShader:
      "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }",
    fragmentShader:
      "uniform sampler2D ground; varying vec2 vUv; void main() { gl_FragColor = texture2D(ground, vUv); }",
    // On the far plane, so every depth a mesh wrote hides it.
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    depthWrite: false,
    toneMapped: false,
    transparent: true,
    // Beneath what is there; both sides are premultiplied.
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneMinusDstAlphaFactor,
    blendDst: THREE.OneFactor,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.Camera();

  const releaseTexture = () => {
    texture?.dispose();
    texture = null;
    material.uniforms.ground.value = null;
    captured = false;
  };

  const captureLayer: CustomLayerInterface = {
    id: MESH_GROUND_CAPTURE_LAYER_ID,
    type: "custom",
    renderingMode: "3d",
    render(gl) {
      captured = false;
      if (!renderer || isPaused()) return;
      const { width, height } = gl.canvas;
      if (width < 1 || height < 1) return;
      renderer.resetState();
      if (
        !texture ||
        texture.image.width !== width ||
        texture.image.height !== height
      ) {
        releaseTexture();
        texture = new THREE.FramebufferTexture(width, height);
        texture.minFilter = THREE.NearestFilter;
        texture.magFilter = THREE.NearestFilter;
        material.uniforms.ground.value = texture;
      }
      renderer.copyFramebufferToTexture(texture);
      captured = true;
      // The depth goes too: the ground's terrain surface would otherwise cut
      // into the meshes that stand on it.
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
  };

  return {
    captureLayer,
    attach(nextRenderer: THREE.WebGLRenderer) {
      renderer = nextRenderer;
    },
    detach() {
      releaseTexture();
      renderer = null;
    },
    /** Lay this frame's ground beneath the frame; nothing without a capture. */
    draw(depthRangeBridge: RenderTargetDepthRangeBridge, range: DepthRange) {
      if (!renderer || !captured) return;
      captured = false;
      depthRangeBridge.render(range, () => renderer!.render(scene, camera));
    },
    dispose() {
      releaseTexture();
      renderer = null;
      quad.geometry.dispose();
      material.dispose();
    },
  };
};

export type MeshGroundUnderlay = ReturnType<typeof createMeshGroundUnderlay>;
