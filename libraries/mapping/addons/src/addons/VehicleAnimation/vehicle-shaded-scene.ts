import type { Map as MapLibreMap } from "maplibre-gl";
import * as THREE from "three";

import {
  acquireSharedThreeScene,
  registerSharedThreeSceneRuntime,
  type SharedThreeSceneRuntime,
} from "@carma-mapping/engines/maplibre";

/**
 * The 3D fleet while the shadow simulation presents the shared three.js scene.
 *
 * That presentation lays its own ground: whatever custom layers drew before it
 * is photographed onto the ground and cleared, so a fleet in a layer of its
 * own ends up flat on the river, under every bridge. For that time the
 * structure joins the shared scene, where it is lit and casts its shadow, and
 * the vehicles are drawn after it against the scene's depth: they move every
 * frame, and a moving member would restart the averaged shadows every frame.
 */

/** edge of the squares the structure is merged by, so far ones can be culled */
const CHUNK_METERS = 400;

/** a box by its corners: bit 0 is +x, bit 1 is +y, bit 2 is +z */
const CORNERS = 8;
const BOX_INDEX = [
  1, 3, 7, 1, 7, 5, 0, 4, 6, 0, 6, 2, 2, 6, 7, 2, 7, 3, 0, 1, 5, 0, 5, 4, 4, 5,
  7, 4, 7, 6, 0, 2, 3, 0, 3, 1,
];
/** so that a chunk's corners fit a 16 bit index */
const MAX_CHUNK_MEMBERS = Math.floor(65536 / CORNERS);

/**
 * Instanced boxes as plain merged meshes, by squares of the ground. The tiled
 * shadows cannot keep the pictures of a scene with instanced receivers, and
 * they read a mesh's extent off its geometry, which for an instanced one is
 * the unit box.
 *
 * The Schwebebahn has 320,000 members, so a box is its eight corners only: the
 * material has to shade flat, and the normals, which point out of the corners,
 * only serve the shadow bias.
 */
export const bakeMembers = (
  meshes: readonly THREE.InstancedMesh[],
  material: THREE.Material,
  chunkMeters = CHUNK_METERS
): THREE.Mesh[] => {
  type Chunk = { meshes: number[]; instances: number[] };
  const squares = new Map<number, Chunk>();
  const chunks: Chunk[] = [];
  meshes.forEach((mesh, meshIndex) => {
    const matrices = mesh.instanceMatrix.array;
    for (let index = 0; index < mesh.count; index++) {
      const column = Math.floor(matrices[index * 16 + 12] / chunkMeters);
      const row = Math.floor(matrices[index * 16 + 14] / chunkMeters);
      const key = column * 100000 + row;
      let chunk = squares.get(key);
      if (!chunk || chunk.meshes.length === MAX_CHUNK_MEMBERS) {
        chunk = { meshes: [], instances: [] };
        squares.set(key, chunk);
        chunks.push(chunk);
      }
      chunk.meshes.push(meshIndex);
      chunk.instances.push(index);
    }
  });

  const color = new THREE.Color();
  return chunks.map((chunk) => {
    const members = chunk.meshes.length;
    const positions = new Float32Array(members * CORNERS * 3);
    const normals = new Int8Array(members * CORNERS * 4);
    const colors = new Uint8Array(members * CORNERS * 4);
    const indices = new Uint16Array(members * BOX_INDEX.length);
    for (let member = 0; member < members; member++) {
      const mesh = meshes[chunk.meshes[member]];
      const m = mesh.instanceMatrix.array;
      const at = chunk.instances[member] * 16;
      const tint = mesh.instanceColor?.array;
      const tintAt = chunk.instances[member] * 3;
      color.copy((mesh.material as THREE.MeshLambertMaterial).color);
      const red = Math.round(255 * color.r * (tint ? tint[tintAt] : 1));
      const green = Math.round(255 * color.g * (tint ? tint[tintAt + 1] : 1));
      const blue = Math.round(255 * color.b * (tint ? tint[tintAt + 2] : 1));
      const lengthX = Math.hypot(m[at], m[at + 1], m[at + 2]) || 1;
      const lengthY = Math.hypot(m[at + 4], m[at + 5], m[at + 6]) || 1;
      const lengthZ = Math.hypot(m[at + 8], m[at + 9], m[at + 10]) || 1;
      const first = member * CORNERS;
      for (let corner = 0; corner < CORNERS; corner++) {
        const x = corner & 1 ? 0.5 : -0.5;
        const y = corner & 2 ? 0.5 : -0.5;
        const z = corner & 4 ? 0.5 : -0.5;
        const vertex = first + corner;
        for (let axis = 0; axis < 3; axis++) {
          const alongX = x * m[at + axis];
          const alongY = y * m[at + 4 + axis];
          const alongZ = z * m[at + 8 + axis];
          positions[vertex * 3 + axis] =
            m[at + 12 + axis] + alongX + alongY + alongZ;
          // three half unit vectors at right angles: length sqrt(3) / 2
          normals[vertex * 4 + axis] = Math.round(
            (127 / (Math.sqrt(3) / 2)) *
              (alongX / lengthX + alongY / lengthY + alongZ / lengthZ)
          );
        }
        colors[vertex * 4] = red;
        colors[vertex * 4 + 1] = green;
        colors[vertex * 4 + 2] = blue;
        colors[vertex * 4 + 3] = 255;
      }
      for (let i = 0; i < BOX_INDEX.length; i++) {
        indices[member * BOX_INDEX.length + i] = first + BOX_INDEX[i];
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute(
      "normal",
      new THREE.InterleavedBufferAttribute(
        new THREE.InterleavedBuffer(normals, 4),
        3,
        0,
        true
      )
    );
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4, true));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return new THREE.Mesh(geometry, material);
  });
};

/** how high the sun stands, as the sine of its elevation, when it is full */
const FULL_SUN_SINE = 0.5;

export type ShadedSceneOptions = {
  map: MapLibreMap;
  id: string;
  /** the origin of the local metre frame, x east, y up, z south */
  originLngLat: [number, number];
  structure: readonly THREE.InstancedMesh[];
  /** the vehicles; taken into the overlay, the caller takes them back */
  vehicles: THREE.Object3D;
  opacity: number;
};

export type ShadedSceneHandle = {
  setOpacity: (opacity: number) => void;
  dispose: () => void;
};

export const mountInShadedScene = (
  options: ShadedSceneOptions
): ShadedSceneHandle => {
  const { map, id, originLngLat, structure, vehicles } = options;
  const lease = acquireSharedThreeScene(map);

  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const applyOpacity = (opacity: number): void => {
    material.opacity = opacity;
    material.transparent = opacity < 1;
    material.needsUpdate = true;
  };
  applyOpacity(options.opacity);

  const structureRoot = new THREE.Group();
  structureRoot.name = `${id}-structure`;
  const members = bakeMembers(structure, material);
  if (members.length > 0) structureRoot.add(...members);

  // the overlay is drawn on its own, without the scene's lights, so it brings
  // a sun that follows the simulated one
  const vehicleRoot = new THREE.Group();
  vehicleRoot.name = `${id}-vehicles`;
  const ambient = new THREE.AmbientLight(0xffffff, 1);
  const sun = new THREE.DirectionalLight(0xfff4e0, 1);
  sun.position.set(100, 300, 150);
  vehicleRoot.add(ambient, sun, sun.target, vehicles);

  const structureRuntime: SharedThreeSceneRuntime = {
    id: `${id}-structure`,
    originLngLat,
    root: structureRoot,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    update: () => undefined,
    dispose: () => {
      for (const mesh of members) mesh.geometry.dispose();
      material.dispose();
      structureRoot.clear();
    },
  };
  const toSun = new THREE.Vector3();
  const followSun: SharedThreeSceneRuntime["setShadowView"] = (view) => {
    if (!view) return;
    // the light's camera looks from the sun onto the scene
    view.camera.getWorldDirection(toSun).negate();
    const strength = THREE.MathUtils.clamp(toSun.y / FULL_SUN_SINE, 0, 1);
    sun.position.copy(toSun).multiplyScalar(300);
    sun.intensity = 1.2 * strength;
    ambient.intensity = 0.5 + 0.7 * strength;
  };
  const vehicleRuntime: SharedThreeSceneRuntime = {
    id: `${id}-vehicles`,
    originLngLat,
    root: vehicleRoot,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    renderAsOverlay: true,
    update: () => undefined,
    // the first is handed over on arrival, the second follows a moving sun
    setShadowView: followSun,
    setLiveShadowView: followSun,
    dispose: () => undefined,
  };

  const runtimes = [structureRuntime, vehicleRuntime];
  for (const runtime of runtimes) lease.layer.addRuntime(runtime);
  const unregister = runtimes.map((runtime) =>
    registerSharedThreeSceneRuntime(map, runtime)
  );
  map.triggerRepaint();

  let disposed = false;
  return {
    setOpacity: applyOpacity,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const remove of unregister) remove();
      for (const runtime of runtimes) lease.layer.removeRuntime(runtime.id);
      lease.release();
      map.triggerRepaint();
    },
  };
};
