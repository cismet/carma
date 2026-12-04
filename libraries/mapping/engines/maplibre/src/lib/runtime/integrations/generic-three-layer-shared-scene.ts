import type { Map as MaplibreMap } from "maplibre-gl";
import * as THREE from "three";

import type {
  GenericCustomLayer,
  GenericLayerSceneHost,
} from "@carma-mapping/engines/threejs";

import type {
  SharedThreeSceneLayer,
  SharedThreeSceneRuntime,
} from "../../core/shared-three-scene-types";
import { getSharedThreeSceneLayer } from "./shared-three-scene-registry";

/** The shared scene this map draws right now, if it is on the map and not paused. */
const getDrawingSharedScene = (
  map: MaplibreMap
): SharedThreeSceneLayer | null => {
  const shared = getSharedThreeSceneLayer(map);
  if (!shared || shared.isRenderingPaused()) return null;
  try {
    return map.getLayer(shared.id) ? shared : null;
  } catch {
    return null;
  }
};

/** Whether three.js would draw any mesh of the scene right now. */
const hasVisibleMesh = (scene: THREE.Object3D): boolean => {
  let found = false;
  scene.traverseVisible((object) => {
    if ((object as THREE.Mesh).isMesh) found = true;
  });
  return found;
};

/**
 * An empty mesh that is never drawn itself. three.js sorts it first among the
 * objects of every pass over the shared scene, so `draw` runs before anything
 * else of that pass. Opaque content after it is sorted out by the depth test.
 * A translucent tileset writes its depth in an opaque depth-only copy first,
 * so content drawn after that copy would still vanish behind it; drawn before
 * it, the tileset's colour then blends over what lies behind its front face.
 */
const createScenePassMarker = (
  name: string,
  draw: (renderer: THREE.WebGLRenderer, camera: THREE.Camera) => void
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> => {
  const marker = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
    })
  );
  marker.name = name;
  marker.frustumCulled = false;
  marker.renderOrder = -Number.MAX_SAFE_INTEGER;
  marker.userData["disableShadowCasting"] = true;
  marker.raycast = () => undefined;
  marker.onBeforeRender = (renderer, _scene, camera) => {
    draw(renderer, camera);
  };
  return marker;
};

/**
 * Draws a generic 3D layer (the vector tree crowns) inside the map's shared
 * three.js scene whenever that scene is on the map.
 *
 * The layer on its own is a custom layer before the shared scene, and a scene
 * that brings its own ground (the textured mesh) clears colour and depth
 * before it draws, which wipes the crowns. Hosted here, the layer's scene is
 * drawn inside the shared scene's own pass, first among its objects: the
 * crowns stand on the mesh, hide behind opaque buildings, and a translucent
 * tileset blends over them like over the ground behind it.
 *
 * Nothing is copied or re-parented: a marker in the shared scene renders the
 * layer's own scene, its lights and colours included, with the pass camera
 * carried into the layer's frame. The layer keeps its source sync, picking and
 * colouring. While the shadow simulation draws shadeable copies of its meshes
 * it hides the originals, and the marker draws nothing. Without a shared
 * scene the layer draws itself as before.
 */
export const hostGenericLayerInSharedScene = (
  map: MaplibreMap,
  layer: GenericCustomLayer
): GenericLayerSceneHost => {
  const runtimeId = `generic-three-layer-${layer.id}`;
  // Its world matrix is where the shared scene places the layer's frame.
  const root = new THREE.Group();
  root.name = runtimeId;
  // three sorts by the enclosing group's order before the object's own.
  root.renderOrder = -Number.MAX_SAFE_INTEGER;
  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = false;
  camera.matrixWorldAutoUpdate = false;

  let host: SharedThreeSceneLayer | null = null;
  let mountedOrigin = "";
  let disposed = false;
  let drawing = false;

  const isLayerShown = (): boolean => {
    try {
      return (
        Boolean(map.getLayer(layer.id)) &&
        map.getLayoutProperty(layer.id, "visibility") !== "none"
      );
    } catch {
      return false;
    }
  };

  const drawLayer = (
    renderer: THREE.WebGLRenderer,
    passCamera: THREE.Camera
  ) => {
    if (drawing || !hasVisibleMesh(layer.scene)) return;
    camera.projectionMatrix.copy(passCamera.projectionMatrix);
    camera.projectionMatrixInverse.copy(passCamera.projectionMatrixInverse);
    camera.matrixWorldInverse.multiplyMatrices(
      passCamera.matrixWorldInverse,
      root.matrixWorld
    );
    camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
    const autoClear = renderer.autoClear;
    // The pass around this one counts its draw calls; keep them.
    const autoReset = renderer.info.autoReset;
    drawing = true;
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    try {
      renderer.render(layer.scene, camera);
    } finally {
      renderer.autoClear = autoClear;
      renderer.info.autoReset = autoReset;
      drawing = false;
    }
  };

  const marker = createScenePassMarker(`${runtimeId}-pass`, drawLayer);
  root.add(marker);

  const runtime: SharedThreeSceneRuntime = {
    id: runtimeId,
    originLngLat: [0, 0],
    root,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    update: () => {
      root.visible = isLayerShown();
    },
    // The shared scene let go of the runtime (removed, or the scene disposed).
    dispose: () => {
      host = null;
    },
  };

  const unmount = () => {
    const current = host;
    host = null;
    if (current?.hasRuntime(runtimeId)) current.removeRuntime(runtimeId);
  };

  const mount = (shared: SharedThreeSceneLayer): boolean => {
    const origin = layer._originMerc?.toLngLat();
    if (!origin) return false;
    unmount();
    runtime.originLngLat = [origin.lng, origin.lat];
    mountedOrigin = `${origin.lng},${origin.lat}`;
    shared.addRuntime(runtime);
    host = shared;
    return true;
  };

  return {
    takesOver() {
      if (disposed) return false;
      const shared = getDrawingSharedScene(map);
      if (!shared) {
        unmount();
        return false;
      }
      const origin = layer._originMerc?.toLngLat();
      const originChanged =
        origin !== undefined && `${origin.lng},${origin.lat}` !== mountedOrigin;
      if (host === shared && shared.hasRuntime(runtimeId) && !originChanged) {
        return true;
      }
      return mount(shared);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unmount();
      marker.geometry.dispose();
      marker.material.dispose();
    },
  };
};
