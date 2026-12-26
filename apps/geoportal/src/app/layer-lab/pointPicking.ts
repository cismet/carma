import type { MapGeoJSONFeature } from "maplibre-gl";
import * as THREE from "three";

export type PinHit = { feature: MapGeoJSONFeature; depth: number };
export type PinTargets = {
  solids: Map<THREE.Object3D, MapGeoJSONFeature>;
  billboards: Map<THREE.BufferGeometry, MapGeoJSONFeature[]>;
};

// Compare projected depth across overlays, including flat icons and labels
// whose screen-space size is applied in the vertex shader.
export const pickPin = (
  { solids, billboards }: PinTargets,
  camera: THREE.Camera,
  world: THREE.Matrix4,
  centerW: number,
  point: { x: number; y: number },
  {
    clientWidth: width,
    clientHeight: height,
  }: Pick<HTMLCanvasElement, "clientWidth" | "clientHeight">,
  surfaces?: () => readonly { root: THREE.Object3D }[]
): PinHit | undefined => {
  if (!width || !height) return;
  const cursor = new THREE.Vector2(
    (2 * point.x) / width - 1,
    1 - (2 * point.y) / height
  );
  let best: PinHit | undefined;
  if (solids.size) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(cursor, camera);
    for (const hit of ray.intersectObjects([...solids.keys()], true)) {
      let object: THREE.Object3D | null = hit.object;
      while (object && !solids.has(object)) object = object.parent;
      const feature = object && solids.get(object);
      if (!feature) continue;
      const depth = hit.point.project(camera).z;
      if (depth < -1 || depth > 1) continue;
      best = { feature, depth };
      break;
    }
  }

  if (billboards.size) {
    const transform = new THREE.Matrix4()
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(world);
    const clip = new THREE.Vector4();
    for (const [geometry, features] of billboards) {
      const position = geometry.getAttribute("position");
      const size = geometry.getAttribute("aSize");
      const offset = geometry.getAttribute("aOffset");
      for (const [index, feature] of features.entries()) {
        // The four corners share the same lifted anchor and layout.
        const i = index * 4;
        clip
          .set(position.getX(i), position.getY(i), position.getZ(i), 1)
          .applyMatrix4(transform);
        if (clip.w <= 0 || Math.abs(clip.z) > clip.w) continue;
        const depth = clip.z / clip.w;
        if (best && best.depth <= depth) continue;
        const ratio = Math.min(4, 0.5 + (0.5 * centerW) / clip.w);
        const x = ((1 + clip.x / clip.w) * width) / 2 + offset.getX(i) * ratio;
        const y = ((1 - clip.y / clip.w) * height) / 2 - offset.getY(i) * ratio;
        if (
          Math.abs(point.x - x) < (size.getX(i) * ratio) / 2 &&
          Math.abs(point.y - y) < (size.getY(i) * ratio) / 2
        ) {
          best = { feature, depth };
        }
      }
    }
  }
  // With hidden occlusion the user can only hit the visible part of a pin.
  // Limit the surface ray to the segment between the near plane and the hit.
  if (best && surfaces) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(cursor, camera);
    const atDepth = (z: number) =>
      new THREE.Vector3(cursor.x, cursor.y, z)
        .unproject(camera)
        .distanceTo(ray.ray.origin);
    ray.near = atDepth(-1);
    ray.far = atDepth(best.depth);
    Object.assign(ray, { firstHitOnly: true });
    const blockers: THREE.Intersection[] = [];
    for (const { root } of surfaces()) {
      root.traverseVisible((object) => {
        if (!blockers.length && (object as THREE.Mesh).isMesh) {
          ray.intersectObject(object, false, blockers);
        }
      });
      if (blockers.length) return;
    }
  }
  return best;
};
