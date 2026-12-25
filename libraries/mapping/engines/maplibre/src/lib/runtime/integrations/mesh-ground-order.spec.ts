// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

vi.mock("./shared-three-scene-layer", () => ({
  buildSharedThreeSceneLayer: vi.fn(),
}));

import { MESH_GROUND_METADATA_KEY } from "../../core/mesh-ground-style";
import { MESH_GROUND_CAPTURE_LAYER_ID } from "./mesh-ground-underlay";
import { acquireSharedThreeScene } from "./shared-three-scene-registry";
import { installSharedThreeSceneRegistryFixture } from "./shared-three-scene-registry.fixture";

type TestLayer = { id: string; type: string; metadata?: object };

const ground: TestLayer = {
  id: "ground",
  type: "fill",
  metadata: { [MESH_GROUND_METADATA_KEY]: true },
};

describe("mesh ground capture order", () => {
  const { sharedLayer } = installSharedThreeSceneRegistryFixture();
  const captureLayer = { id: MESH_GROUND_CAPTURE_LAYER_ID, type: "custom" };

  const createMap = (layers: TestLayer[]) => {
    const insert = (layer: TestLayer, beforeId?: string) => {
      const index = beforeId
        ? layers.findIndex(({ id }) => id === beforeId)
        : layers.length;
      layers.splice(index, 0, layer);
    };
    const remove = (id: string) =>
      layers.splice(
        layers.findIndex((layer) => layer.id === id),
        1
      )[0];
    return {
      getStyle: () => ({
        layers: layers.filter(({ type }) => type !== "custom"),
      }),
      getLayersOrder: () => layers.map(({ id }) => id),
      getLayer: (id: string) => {
        const layer = layers.find((candidate) => candidate.id === id);
        return id === sharedLayer.id && layer
          ? { implementation: sharedLayer }
          : layer;
      },
      addLayer: vi.fn(insert),
      moveLayer: vi.fn((id: string, beforeId?: string) =>
        insert(remove(id), beforeId)
      ),
      removeLayer: vi.fn(remove),
      getLayoutProperty: vi.fn(),
      setLayoutProperty: vi.fn(),
      getPaintProperty: vi.fn(),
      setPaintProperty: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
    };
  };
  const ids = (layers: TestLayer[]) => layers.map(({ id }) => id);

  it("sits right above the ground and goes with it", () => {
    Object.assign(sharedLayer, {
      type: "custom",
      getMeshGroundCaptureLayer: () => captureLayer,
    });
    const layers: TestLayer[] = [ground, { id: "roads", type: "line" }];
    const map = createMap(layers);
    const lease = acquireSharedThreeScene(map as never);

    expect(ids(layers)).toEqual([
      "ground",
      MESH_GROUND_CAPTURE_LAYER_ID,
      "roads",
      sharedLayer.id,
    ]);

    lease.release();
    expect(ids(layers)).toEqual(["ground", "roads"]);
  });

  it("is not mounted without a ground, nor under a terrain that wears it", () => {
    Object.assign(sharedLayer, {
      type: "custom",
      getMeshGroundCaptureLayer: () => captureLayer,
    });
    const plain: TestLayer[] = [{ id: "roads", type: "line" }];
    acquireSharedThreeScene(createMap(plain) as never);
    expect(ids(plain)).toEqual(["roads", sharedLayer.id]);

    sharedLayer.getRuntimes.mockReturnValue([
      { providesTerrain: true, mapStyleProjectionBlend: "replace" },
    ] as never);
    const worn: TestLayer[] = [ground];
    acquireSharedThreeScene(createMap(worn) as never);
    expect(ids(worn)).toEqual(["ground", sharedLayer.id]);
  });
});
