import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { carma, registerMapping, type MapAdapter } from "@carma-api";
import type { LibreLayer } from "@carma-mapping/core";

const background = vi.hoisted(() => ({
  list: () => [{ id: "stadtplan", title: "Stadtplan", group: "stadtplan" }],
  choose: vi.fn(() => true),
}));
// the hook alone: core's barrel brings the whole map engine
vi.mock("@carma-mapping/core", () => ({
  useBackgroundChoice: () => background,
}));

import { appLayerIds, useAppLayers } from "./use-app-layers";

const LAYERS = [
  { type: "geojson", name: "POIs", data: "poi.json" },
  { type: "wms", url: "https://example.org/wms", layers: "a,b" },
  { type: "vector", name: "top", style: "top.json", carmaLayerId: "trees" },
  { type: "vector", name: "low", style: "low.json", carmaLayerId: "trees" },
] as LibreLayer[];

const isAvailable = (name: string) =>
  carma.list().find((fn) => fn.name === name)?.available;

beforeEach(() => {
  // the layer functions need a map on the page
  registerMapping({} as MapAdapter);
});

describe("appLayerIds", () => {
  it("names a layer after its carma id, its name or its WMS layers", () => {
    expect(appLayerIds(LAYERS)).toEqual(["POIs", "a,b", "trees"]);
  });
});

describe("useAppLayers", () => {
  it("draws the app's own array while nothing is hidden", () => {
    const { result } = renderHook(() => useAppLayers(LAYERS, false));
    expect(result.current).toBe(LAYERS);
  });

  it("hides and shows a layer, with all parts of the same id", async () => {
    const { result } = renderHook(() => useAppLayers(LAYERS, false));

    await act(async () => {
      await carma.call("mapping2D.setLayerVisibility", {
        layerId: "trees",
        visible: false,
      });
      // answered at once, before the next render
      await expect(
        carma.call("mapping2D.getLayerVisibility", { layerId: "trees" })
      ).resolves.toBe(false);
    });
    expect(result.current).toEqual(LAYERS.slice(0, 2));
    await expect(carma.call("mapping2D.getLayerIDs")).resolves.toEqual([
      "POIs",
      "a,b",
      "trees",
    ]);

    await act(async () => {
      await carma.call("mapping2D.setLayerVisibility", {
        layerId: "trees",
        visible: true,
      });
    });
    expect(result.current).toBe(LAYERS);
  });

  it("does not offer to add or remove layers", () => {
    renderHook(() => useAppLayers(LAYERS, false));
    expect(isAvailable("mapping2D.setLayerVisibility")).toBe(true);
    expect(isAvailable("mapping2D.addLayer")).toBe(false);
    expect(isAvailable("mapping2D.removeLayer")).toBe(false);
  });

  it("offers the base maps unless the app sets its own", () => {
    const { rerender } = renderHook(
      ({ own }: { own: boolean }) => useAppLayers(LAYERS, own),
      { initialProps: { own: false } }
    );
    expect(isAvailable("mapping2D.setBackgroundLayer")).toBe(true);
    rerender({ own: true });
    expect(isAvailable("mapping2D.setBackgroundLayer")).toBe(false);
  });

  it("takes its functions back on unmount", () => {
    const { unmount } = renderHook(() => useAppLayers(LAYERS, false));
    unmount();
    expect(isAvailable("mapping2D.getLayerIDs")).toBe(false);
  });
});
