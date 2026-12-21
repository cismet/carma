import * as THREE from "three";
import type { MapGeoJSONFeature } from "maplibre-gl";

// One double-sided mesh per fill colour. Walls and lids for one feature
// occupy a contiguous range in its triangle index, including all its parts.
export type GlassPart = {
  feature: MapGeoJSONFeature;
  endFace: number;
  outline: number[];
};

export const pickGlass = (
  batches: Map<THREE.Mesh, GlassPart[]>,
  camera: THREE.Camera,
  point: { x: number; y: number },
  canvas: Pick<HTMLCanvasElement, "clientWidth" | "clientHeight">,
  lidVisible = true
) => {
  if (!canvas.clientWidth || !canvas.clientHeight) return;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(
    new THREE.Vector2(
      (2 * point.x) / canvas.clientWidth - 1,
      1 - (2 * point.y) / canvas.clientHeight
    ),
    camera
  );
  const hits = ray.intersectObjects<THREE.Mesh>([...batches.keys()], false);
  // All three vertices of a lid triangle carry aTop = 1.
  const hit = lidVisible
    ? hits[0]
    : hits.find(
        ({ object, face }) =>
          face && !object.geometry.getAttribute("aTop").getX(face.a)
      );
  const face = hit?.faceIndex;
  if (face == null) return;
  return batches.get(hit.object)?.find((part) => face < part.endFace)?.feature;
};
