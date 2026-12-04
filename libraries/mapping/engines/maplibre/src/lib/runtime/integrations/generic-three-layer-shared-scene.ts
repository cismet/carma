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

/**
 * Draws a generic 3D layer (the vector tree crowns) inside the map's shared
 * three.js scene whenever that scene is on the map.
 *
 * The layer on its own is a custom layer before the shared scene, and a scene
 * that brings its own ground (the textured mesh) clears colour and depth
 * before it draws, which wipes the crowns. As an overlay runtime the layer's
 * scene is drawn after that ground, into the depth the scene has just
 * written, so the crowns stand on the mesh and hide behind its buildings.
 *
 * Nothing is copied or re-parented: the overlay renders the layer's own scene,
 * its lights included, with the frame's camera carried into the layer's
 * frame. The layer keeps its source sync, picking and colouring; the shadow
 * simulation's copies of its meshes keep working as before. Without a shared
 * scene the layer draws itself as before.
 */
export const hostGenericLayerInSharedScene = (
  map: MaplibreMap,
  layer: GenericCustomLayer
): GenericLayerSceneHost => {
  const runtimeId = `generic-three-layer-${layer.id}`;
  // Empty: its world matrix is where the shared scene places the layer's frame.
  const root = new THREE.Group();
  root.name = runtimeId;
  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = false;
  camera.matrixWorldAutoUpdate = false;

  let host: SharedThreeSceneLayer | null = null;
  let mountedOrigin = "";
  let disposed = false;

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

  const runtime: SharedThreeSceneRuntime = {
    id: runtimeId,
    originLngLat: [0, 0],
    root,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    renderAsOverlay: true,
    update: () => {
      root.visible = isLayerShown();
    },
    renderOverlay: (renderer, frame) => {
      const source = frame.renderCamera;
      camera.projectionMatrix.copy(source.projectionMatrix);
      camera.projectionMatrixInverse.copy(source.projectionMatrixInverse);
      camera.matrixWorldInverse.multiplyMatrices(
        source.matrixWorldInverse,
        root.matrixWorld
      );
      camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
      renderer.render(layer.scene, camera);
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
    },
  };
};
