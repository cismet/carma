// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

vi.mock("./shared-three-scene-layer", () => ({
  buildSharedThreeSceneLayer: vi.fn(),
}));

import { acquireSharedThreeScene } from "./shared-three-scene-registry";
import { installSharedThreeSceneRegistryFixture } from "./shared-three-scene-registry.fixture";

describe("shared Three.js scene registry", () => {
  const { sharedLayer } = installSharedThreeSceneRegistryFixture();

  it("keeps the authored filter of point labels over terrain tiles", () => {
    const listeners = new Map<string, () => void>();
    const placeLayer = {
      id: "place-city",
      type: "symbol",
      source: "basemap",
      "source-layer": "place",
    };
    const layers = [{ id: sharedLayer.id, type: "custom" }, placeLayer];
    const originalFilter = ["==", "class", "city"];
    let currentFilter: unknown = originalFilter;
    type Point3 = readonly [number, number, number];
    let volumes: Array<{
      id: string;
      kind: string;
      loadReason: "viewport";
      minimum: Point3;
      maximum: Point3;
    }> = [
      {
        id: "12/34/56",
        kind: "terrain-tile",
        loadReason: "viewport",
        minimum: [-10, 100, -20],
        maximum: [30, 200, 40],
      },
    ];
    sharedLayer.getRuntimes.mockReturnValue([
      {
        id: "terrain",
        providesTerrain: true,
        getActiveTileVolumes: () => volumes,
      } as never,
    ]);
    const map = {
      getStyle: vi.fn(() => ({ layers: [placeLayer] })),
      getLayersOrder: vi.fn(() => layers.map(({ id }) => id)),
      getLayer: vi.fn((id: string) =>
        id === sharedLayer.id
          ? { implementation: sharedLayer }
          : layers.find((layer) => layer.id === id)
      ),
      getFilter: vi.fn(() => currentFilter),
      setFilter: vi.fn((_id: string, filter: unknown) => {
        currentFilter = filter;
      }),
      getLayoutProperty: vi.fn(),
      setLayoutProperty: vi.fn(),
      getPaintProperty: vi.fn(),
      setPaintProperty: vi.fn(),
      addLayer: vi.fn(),
      moveLayer: vi.fn(),
      removeLayer: vi.fn(),
      on: vi.fn((event: string, handler: () => void) => {
        listeners.set(event, handler);
      }),
      off: vi.fn(),
    };

    const lease = acquireSharedThreeScene(map as never, {
      mapStylePresentation: true,
    });
    lease.setLocationLabelColor("#fff2d8");
    lease.setMeshLabelStyle(true);
    volumes = [
      {
        id: "12/35/56",
        kind: "terrain-tile",
        loadReason: "viewport",
        minimum: [30, 100, -20],
        maximum: [70, 200, 40],
      },
    ];
    listeners.get("styledata")?.();
    vi.advanceTimersByTime(1000);

    // A filter change reloads the symbol tiles; point labels never get one.
    expect(map.setFilter).not.toHaveBeenCalled();
    expect(currentFilter).toBe(originalFilter);
    lease.release();
    expect(map.setFilter).not.toHaveBeenCalled();
  });
});
