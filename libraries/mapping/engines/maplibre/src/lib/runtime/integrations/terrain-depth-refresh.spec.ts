import { describe, expect, it, vi } from "vitest";
import { attachTerrainDepthRefresh } from "./terrain-depth-refresh";

describe("attachTerrainDepthRefresh", () => {
  const fakeMap = (terrainSource: string | null, withPainter = true) => {
    const handlers: Record<string, (event: unknown) => void> = {};
    const terrainFacilitator = { dirty: false };
    const map = {
      on: (type: string, fn: (event: unknown) => void) => (handlers[type] = fn),
      off: vi.fn(),
      getTerrain: () => (terrainSource ? { source: terrainSource } : null),
      painter: withPainter ? { terrainFacilitator } : null,
    };
    const sourceData = (sourceId: string, withTile = true) =>
      handlers.sourcedata({
        dataType: "source",
        sourceId,
        tile: withTile ? {} : undefined,
      });
    return { map, terrainFacilitator, sourceData };
  };

  it("marks the depth pass dirty when a terrain tile arrives", () => {
    const { map, terrainFacilitator, sourceData } = fakeMap("dem");
    attachTerrainDepthRefresh(map as never);
    sourceData("dem");
    expect(terrainFacilitator.dirty).toBe(true);
  });

  it("ignores other sources and events without a tile", () => {
    const { map, terrainFacilitator, sourceData } = fakeMap("dem");
    attachTerrainDepthRefresh(map as never);
    sourceData("vector");
    sourceData("dem", false);
    expect(terrainFacilitator.dirty).toBe(false);
  });

  it("does nothing without terrain or painter", () => {
    const noTerrain = fakeMap(null);
    attachTerrainDepthRefresh(noTerrain.map as never);
    noTerrain.sourceData("dem");
    expect(noTerrain.terrainFacilitator.dirty).toBe(false);

    const noPainter = fakeMap("dem", false);
    attachTerrainDepthRefresh(noPainter.map as never);
    expect(() => noPainter.sourceData("dem")).not.toThrow();
  });

  it("detaches its listener", () => {
    const { map } = fakeMap("dem");
    const detach = attachTerrainDepthRefresh(map as never);
    detach();
    expect(map.off).toHaveBeenCalledWith("sourcedata", expect.any(Function));
  });
});
