import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Map as MaplibreMap } from "maplibre-gl";
import { MercatorCoordinate } from "maplibre-gl";
import * as THREE from "three";

import type { GenericCustomLayer } from "@carma-mapping/engines/threejs";

import type {
  SharedThreeSceneLayer,
  SharedThreeSceneRuntime,
} from "../../core/shared-three-scene-types";
import { getSharedThreeSceneLayer } from "./shared-three-scene-registry";
import { hostGenericLayerInSharedScene } from "./generic-three-layer-shared-scene";

vi.mock("./shared-three-scene-registry", () => ({
  getSharedThreeSceneLayer: vi.fn(),
}));

const RUNTIME_ID = "generic-three-layer-3d-generic";

const createSharedScene = () => {
  const runtimes = new Map<string, SharedThreeSceneRuntime>();
  let paused = false;
  const shared = {
    id: "carma-shared-three-scene",
    isRenderingPaused: () => paused,
    addRuntime: vi.fn((runtime: SharedThreeSceneRuntime) => {
      runtimes.set(runtime.id, runtime);
    }),
    removeRuntime: vi.fn((id: string) => {
      const runtime = runtimes.get(id);
      runtimes.delete(id);
      runtime?.dispose();
    }),
    hasRuntime: (id: string) => runtimes.has(id),
  };
  return {
    shared,
    runtimes,
    pause: (value: boolean) => {
      paused = value;
    },
  };
};

const createMap = (layerIds: Set<string>) =>
  ({
    getLayer: (id: string) => (layerIds.has(id) ? { id } : undefined),
    getLayoutProperty: () => "visible",
  } as unknown as MaplibreMap);

const createLayer = (lngLat: [number, number] | null) =>
  ({
    id: "3d-generic",
    scene: new THREE.Scene(),
    _originMerc: lngLat ? MercatorCoordinate.fromLngLat(lngLat, 0) : null,
  } as unknown as GenericCustomLayer);

describe("hostGenericLayerInSharedScene", () => {
  beforeEach(() => {
    vi.mocked(getSharedThreeSceneLayer).mockReset();
  });

  it("leaves the layer to draw itself while the map has no shared scene", () => {
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(undefined);
    const host = hostGenericLayerInSharedScene(
      createMap(new Set(["3d-generic"])),
      createLayer([7.15, 51.25])
    );
    expect(host.takesOver()).toBe(false);
  });

  it("joins the shared scene as an overlay placed at the layer's origin", () => {
    const { shared, runtimes } = createSharedScene();
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(
      shared as unknown as SharedThreeSceneLayer
    );
    const host = hostGenericLayerInSharedScene(
      createMap(new Set(["3d-generic", shared.id])),
      createLayer([7.15, 51.25])
    );

    expect(host.takesOver()).toBe(true);
    expect(host.takesOver()).toBe(true);
    expect(shared.addRuntime).toHaveBeenCalledTimes(1);
    const runtime = runtimes.get(RUNTIME_ID)!;
    expect(runtime.renderAsOverlay).toBe(true);
    expect(runtime.providesTerrain).toBe(false);
    expect(runtime.originLngLat[0]).toBeCloseTo(7.15, 9);
    expect(runtime.originLngLat[1]).toBeCloseTo(51.25, 9);
  });

  it("waits for the layer's first build before joining", () => {
    const { shared } = createSharedScene();
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(
      shared as unknown as SharedThreeSceneLayer
    );
    const host = hostGenericLayerInSharedScene(
      createMap(new Set(["3d-generic", shared.id])),
      createLayer(null)
    );
    expect(host.takesOver()).toBe(false);
    expect(shared.addRuntime).not.toHaveBeenCalled();
  });

  it("hands drawing back once the shared scene leaves the map or pauses", () => {
    const { shared, runtimes, pause } = createSharedScene();
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(
      shared as unknown as SharedThreeSceneLayer
    );
    const layerIds = new Set(["3d-generic", shared.id]);
    const host = hostGenericLayerInSharedScene(
      createMap(layerIds),
      createLayer([7.15, 51.25])
    );
    expect(host.takesOver()).toBe(true);

    pause(true);
    expect(host.takesOver()).toBe(false);
    expect(runtimes.has(RUNTIME_ID)).toBe(false);

    pause(false);
    expect(host.takesOver()).toBe(true);
    layerIds.delete(shared.id);
    expect(host.takesOver()).toBe(false);
    expect(runtimes.has(RUNTIME_ID)).toBe(false);
  });

  it("rejoins when the shared scene dropped the runtime", () => {
    const { shared, runtimes } = createSharedScene();
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(
      shared as unknown as SharedThreeSceneLayer
    );
    const host = hostGenericLayerInSharedScene(
      createMap(new Set(["3d-generic", shared.id])),
      createLayer([7.15, 51.25])
    );
    host.takesOver();
    shared.removeRuntime(RUNTIME_ID);

    expect(host.takesOver()).toBe(true);
    expect(runtimes.has(RUNTIME_ID)).toBe(true);
    expect(shared.addRuntime).toHaveBeenCalledTimes(2);
  });

  it("moves along when the layer's origin changes", () => {
    const { shared, runtimes } = createSharedScene();
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(
      shared as unknown as SharedThreeSceneLayer
    );
    const layer = createLayer([7.15, 51.25]);
    const host = hostGenericLayerInSharedScene(
      createMap(new Set(["3d-generic", shared.id])),
      layer
    );
    host.takesOver();
    layer._originMerc = MercatorCoordinate.fromLngLat([7.2, 51.27], 0);

    expect(host.takesOver()).toBe(true);
    expect(runtimes.get(RUNTIME_ID)!.originLngLat[0]).toBeCloseTo(7.2, 9);
  });

  it("leaves the shared scene for good on dispose", () => {
    const { shared, runtimes } = createSharedScene();
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(
      shared as unknown as SharedThreeSceneLayer
    );
    const host = hostGenericLayerInSharedScene(
      createMap(new Set(["3d-generic", shared.id])),
      createLayer([7.15, 51.25])
    );
    host.takesOver();
    host.dispose();

    expect(runtimes.has(RUNTIME_ID)).toBe(false);
    expect(host.takesOver()).toBe(false);
  });

  it("draws the layer's own scene with the frame camera carried into its frame", () => {
    const { shared, runtimes } = createSharedScene();
    vi.mocked(getSharedThreeSceneLayer).mockReturnValue(
      shared as unknown as SharedThreeSceneLayer
    );
    const layer = createLayer([7.15, 51.25]);
    const host = hostGenericLayerInSharedScene(
      createMap(new Set(["3d-generic", shared.id])),
      layer
    );
    host.takesOver();
    const runtime = runtimes.get(RUNTIME_ID)!;
    runtime.root.position.set(10, 0, -20);
    runtime.root.updateMatrixWorld(true);
    const frameCamera = new THREE.PerspectiveCamera();
    frameCamera.position.set(0, 100, 0);
    frameCamera.updateMatrixWorld(true);
    const render = vi.fn();

    runtime.renderOverlay!(
      { render } as unknown as THREE.WebGLRenderer,
      { renderCamera: frameCamera } as never
    );

    const [scene, camera] = render.mock.calls[0] as [
      THREE.Scene,
      THREE.Camera
    ];
    expect(scene).toBe(layer.scene);
    // the layer's origin sits at (10, 0, -20) in the scene, 100 m below the camera
    const origin = new THREE.Vector3().applyMatrix4(camera.matrixWorldInverse);
    expect(origin.toArray()).toEqual(
      new THREE.Vector3(10, 0, -20)
        .applyMatrix4(frameCamera.matrixWorldInverse)
        .toArray()
    );
  });
});
