import * as THREE from "three";
import type { PinTargets } from "./pointPicking";
import { isSelected, type PolygonSelection } from "./polygonSelection";

// Each icon or label has four vertices, even when many pins share a sprite.
export const markSelectedPins = (
  { billboards, solids }: PinTargets,
  selection: PolygonSelection
) => {
  for (const [geometry, features] of billboards) {
    const flags = geometry.getAttribute("aSelected") as THREE.BufferAttribute;
    features.forEach((feature, i) => {
      flags.array.fill(
        isSelected(selection, feature) ? 1 : 0,
        i * 4,
        i * 4 + 4
      );
    });
    flags.needsUpdate = true;
  }
  const heads: THREE.Object3D[] = [];
  for (const [head, feature] of solids) {
    if (isSelected(selection, feature)) heads.push(head);
  }
  return heads;
};

// Offset copies in screen space keep the border constant through zoom
// and rotation without adding anything to the picking or shadow passes.
export const createPinOutline = (
  heads: THREE.Object3D[],
  blue: THREE.Vector3
) => {
  if (!heads.length) return null;
  const copies = 12;
  const delta = new THREE.Vector2();
  const colour = new THREE.Vector3();
  const material = new THREE.ShaderMaterial({
    uniforms: { uDelta: { value: delta }, uColour: { value: colour } },
    vertexShader: `
      uniform vec2 uDelta;
      void main() {
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        float angle = 6.28318530718 * float(gl_InstanceID) / ${copies}.0;
        clip.xy += vec2(cos(angle), sin(angle)) * uDelta * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: `
      uniform vec3 uColour;
      void main() { gl_FragColor = vec4(uColour, 1.0); }`,
    depthWrite: false,
  });
  const group = new THREE.Group();
  const shells: THREE.InstancedMesh[] = [];
  for (const head of heads) {
    head.traverseVisible((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const shell = new THREE.InstancedMesh(part.geometry, material, copies);
      shell.frustumCulled = false;
      shell.matrixWorldAutoUpdate = false;
      shell.matrixWorld = part.matrixWorld;
      group.add(shell);
      shells.push(shell);
    });
  }
  const outerWidth = 4;
  const writeDepth = (
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    viewport: THREE.Vector2,
    depthFunc: THREE.DepthModes
  ) => {
    delta.set((2 * outerWidth) / viewport.x, (2 * outerWidth) / viewport.y);
    material.depthFunc = depthFunc;
    material.depthWrite = true;
    material.colorWrite = false;
    material.uniformsNeedUpdate = true;
    renderer.render(group, camera);
    material.depthFunc = THREE.LessEqualDepth;
    material.depthWrite = false;
    material.colorWrite = true;
  };
  return {
    // In "front" mode the depth prepass must include the outline too, so
    // terrain does not clip the rim where it extends beyond the pin.
    prepareFrontDepth(
      renderer: THREE.WebGLRenderer,
      camera: THREE.Camera,
      viewport: THREE.Vector2
    ) {
      if (!viewport.x || !viewport.y) return;
      for (const head of heads) head.updateWorldMatrix(true, true);
      writeDepth(renderer, camera, viewport, THREE.AlwaysDepth);
    },
    render(
      renderer: THREE.WebGLRenderer,
      camera: THREE.Camera,
      viewport: THREE.Vector2
    ) {
      if (!viewport.x || !viewport.y) return;
      // All pin faces have written depth. Only a nearer object can now
      // interrupt the border, regardless of the order of the signs.
      for (const width of [outerWidth, 1.25]) {
        delta.set((2 * width) / viewport.x, (2 * width) / viewport.y);
        if (width === outerWidth) colour.copy(blue);
        else colour.setScalar(1);
        material.uniformsNeedUpdate = true;
        renderer.render(group, camera);
      }
      // The shifted copies also cover parts of their own face. Restore
      // just those heads with the same depth test as the visible pass.
      for (const head of heads) renderer.render(head, camera);
      // Protect the rim from farther signs in layers drawn later. Writing
      // this depth earlier could clip the selected head's own lettering.
      writeDepth(renderer, camera, viewport, THREE.LessEqualDepth);
    },
    dispose() {
      for (const shell of shells) shell.dispose();
      material.dispose();
    },
  };
};
