// @vitest-environment node

import "./shadow-scene.test-mocks";

import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

import { buildRasterDemTerrainRuntime } from "@carma-mapping/engines/maplibre/terrain";
import {
  acquireSharedThreeScene,
  getSharedThreeSceneRuntimes,
  subscribeSharedThreeSceneContent,
} from "@carma-mapping/engines/maplibre";

import { buildShadowSimulationScene } from "./shadow-scene";
import {
  sharedLayer,
  setMapStylePresentation,
  setRuntimePresentationHeld,
  TEST_TERRAIN_SOURCE,
} from "./shadow-scene.test-support";

const createMap = () => ({
  getCenter: vi.fn(() => ({ lng: 7.15, lat: 51.256 })),
  getZoom: vi.fn(() => 16),
  getCanvas: vi.fn(() => ({ clientWidth: 800, clientHeight: 600 })),
  unproject: vi.fn(([x, y]: [number, number]) => ({
    lng: 7.15 + (x / 800 - 0.5) * 0.02,
    lat: 51.256 + (0.5 - y / 600) * 0.02,
  })),
  getLight: vi.fn(() => ({ anchor: "viewport" })),
  isStyleLoaded: vi.fn(() => true),
  setLight: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
  triggerRepaint: vi.fn(),
});

const createGround = () => {
  let finishFirstCut!: (loaded: boolean) => void;
  const ground = {
    id: "shadow-simulation-raster-dem-test",
    originLngLat: [7.15, 51.256] as [number, number],
    root: new THREE.Group(),
    ready: new Promise<boolean>((resolve) => {
      finishFirstCut = resolve;
    }),
    update: vi.fn(),
    setShadowView: vi.fn(),
    setMaterialColor: vi.fn(),
    getElevation: vi.fn(() => 150),
    getActiveTileVolumes: vi.fn(() => []),
    dispose: vi.fn(),
  };
  vi.mocked(buildRasterDemTerrainRuntime).mockReturnValue(ground as never);
  return { ground, finishFirstCut: (loaded: boolean) => finishFirstCut(loaded) };
};

const createBuildings = (providesTerrain?: boolean) => {
  const setShadowSimulationStyle = vi.fn();
  vi.mocked(getSharedThreeSceneRuntimes).mockReturnValue([
    {
      id: "lod2",
      root: new THREE.Group(),
      providesTerrain,
      setShadowSimulationStyle,
    } as never,
  ]);
  return setShadowSimulationStyle;
};

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("shadow scene ground presentation", () => {
  it.each([true, false])(
    "keeps the plain view until the ground's first cut (loaded=%s), then switches at once",
    async (loaded) => {
      vi.stubGlobal("window", { setTimeout, clearTimeout });
      const { ground, finishFirstCut } = createGround();
      const restyleBuildings = createBuildings();
      const addRuntime = vi.spyOn(sharedLayer, "addRuntime");
      const controller = buildShadowSimulationScene(createMap() as never, {
        terrain: TEST_TERRAIN_SOURCE as never,
      });
      try {
        expect(acquireSharedThreeScene).toHaveBeenCalledWith(
          expect.anything(),
          { mapStylePresentation: false }
        );
        expect(setRuntimePresentationHeld).toHaveBeenCalledWith(
          ground.id,
          true
        );
        const groundAdded = addRuntime.mock.calls.findIndex(
          ([runtime]) => runtime.id === ground.id
        );
        expect(groundAdded).toBeGreaterThanOrEqual(0);
        expect(
          setRuntimePresentationHeld.mock.invocationCallOrder[0]
        ).toBeLessThan(addRuntime.mock.invocationCallOrder[groundAdded]);

        // new building content while held keeps its own look
        vi.mocked(subscribeSharedThreeSceneContent).mock.lastCall![1]();
        await flush();
        expect(restyleBuildings).not.toHaveBeenCalled();
        expect(setMapStylePresentation).not.toHaveBeenCalled();

        finishFirstCut(loaded);
        await flush();
        expect(setRuntimePresentationHeld).toHaveBeenLastCalledWith(
          ground.id,
          false
        );
        expect(setMapStylePresentation).toHaveBeenCalledWith(true);
        expect(restyleBuildings).toHaveBeenCalledWith(
          expect.objectContaining({ fullOpacity: expect.any(Boolean) })
        );
      } finally {
        controller.dispose();
        vi.unstubAllGlobals();
      }
    }
  );

  it("does not hold when a mesh already supplies the ground", () => {
    createGround();
    const restyleBuildings = createBuildings(true);
    const controller = buildShadowSimulationScene(createMap() as never, {
      terrain: TEST_TERRAIN_SOURCE as never,
    });
    try {
      expect(acquireSharedThreeScene).toHaveBeenCalledWith(expect.anything(), {
        mapStylePresentation: true,
      });
      expect(setRuntimePresentationHeld).not.toHaveBeenCalledWith(
        expect.anything(),
        true
      );
      expect(restyleBuildings).toHaveBeenCalledWith(
        expect.objectContaining({ fullOpacity: expect.any(Boolean) })
      );
    } finally {
      controller.dispose();
    }
  });
});
