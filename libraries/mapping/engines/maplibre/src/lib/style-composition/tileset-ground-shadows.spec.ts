import { afterEach, describe, expect, it, vi } from "vitest";
import type { StyleSpecification } from "maplibre-gl";

import {
  findTilesetGroundShadowLayers,
  holdTilesetGroundShadows,
  releaseTilesetGroundShadows,
  watchTilesetBuildingsShown,
} from "./tileset-ground-shadows";

const TILESET = "/lod2_3d_hell/tileset.json";

const tilesetBlock = { renderMode: "tiles3d", tilesetUrl: TILESET };

// tiles.cismet.de/lod2_3d_hell/lod2-3d-hell.style.json as the map gets it:
// every layer carries the "layer-id" of the style it came from, the merge
// copies the style's `3d` block onto the ground layer as well, and baked
// lighting is declared the way `markBakedLightingStyle` declares it
const buildingStyle = (group: string, baked = true): StyleSpecification => ({
  version: 8,
  sources: { [`${group}-lod2`]: { type: "vector", tiles: ["/lod2"] } },
  layers: [
    {
      id: `${group}-lod2_3d_hell`,
      type: "background",
      metadata: {
        "layer-id": group,
        carmaConf: {
          "3d": { ...tilesetBlock, ...(baked && { bakedLighting: true }) },
        },
      },
      layout: { visibility: "none" },
      paint: { "background-opacity": 0 },
    },
    {
      id: `${group}-lod2_3d_hell-schatten`,
      type: "fill",
      source: `${group}-lod2`,
      "source-layer": "schatten",
      metadata: {
        "layer-id": group,
        carmaConf: {
          ...(baked && { bakedLighting: true }),
          "3d": tilesetBlock,
        },
      },
      paint: { "fill-color": "#45467A", "fill-opacity": 0.3 },
    },
  ],
});

const withBasemap = (style: StyleSpecification): StyleSpecification => ({
  ...style,
  sources: { ...style.sources, base: { type: "vector", tiles: ["/base"] } },
  layers: [
    {
      id: "bg-park",
      type: "fill",
      source: "base",
      "source-layer": "park",
      metadata: { "layer-id": "bg" },
      paint: { "fill-opacity": 0.8 },
    },
    ...style.layers,
  ],
});

const paintOf = (style: StyleSpecification, id: string) =>
  (
    style.layers.find((layer) => layer.id === id) as {
      paint?: Record<string, unknown>;
    }
  ).paint;

describe("baked ground shadows wait for their buildings", () => {
  it("holds the ground shadows at zero opacity until the tileset is shown", () => {
    const style = withBasemap(buildingStyle("bg3d-0"));
    const held = holdTilesetGroundShadows(style, new Set());
    expect(paintOf(held, "bg3d-0-lod2_3d_hell-schatten")).toEqual({
      "fill-color": "#45467A",
      "fill-opacity": 0,
    });
    // the basemap and the carrier are not ground shadows
    expect(paintOf(held, "bg-park")).toEqual({ "fill-opacity": 0.8 });
    expect(paintOf(held, "bg3d-0-lod2_3d_hell")).toEqual({
      "background-opacity": 0,
    });
    expect(paintOf(style, "bg3d-0-lod2_3d_hell-schatten")).toEqual({
      "fill-color": "#45467A",
      "fill-opacity": 0.3,
    });
  });

  it("hands the style over unchanged once the tileset is shown", () => {
    const style = withBasemap(buildingStyle("bg3d-0"));
    expect(holdTilesetGroundShadows(style, new Set([TILESET]))).toBe(style);
  });

  it("leaves a style without baked lighting alone", () => {
    const style = withBasemap(buildingStyle("bg3d-0", false));
    expect(holdTilesetGroundShadows(style, new Set())).toBe(style);
    expect(findTilesetGroundShadowLayers(style, TILESET)).toEqual([]);
  });

  it("finds only the ground shadows of the tileset's own style", () => {
    const style = withBasemap(buildingStyle("bg3d-0"));
    expect(
      findTilesetGroundShadowLayers(style, TILESET).map(({ id }) => id)
    ).toEqual(["bg3d-0-lod2_3d_hell-schatten"]);
    expect(findTilesetGroundShadowLayers(style, "/other.json")).toEqual([]);
  });

  it("gives the ground shadows the composed opacity back on release", () => {
    const composed = withBasemap(buildingStyle("bg3d-0"));
    const map = {
      getLayer: vi.fn((id: string) => (id.startsWith("bg3d-0") ? {} : null)),
      setPaintProperty: vi.fn(),
    };
    releaseTilesetGroundShadows(map as never, composed, TILESET);
    expect(map.setPaintProperty.mock.calls).toEqual([
      ["bg3d-0-lod2_3d_hell-schatten", "fill-opacity", 0.3],
    ]);
  });

  it("restores MapLibre's default where the style sets no opacity", () => {
    const composed = buildingStyle("bg3d-0");
    delete paintOf(composed, "bg3d-0-lod2_3d_hell-schatten")!["fill-opacity"];
    const map = { getLayer: () => ({}), setPaintProperty: vi.fn() };
    releaseTilesetGroundShadows(map as never, composed, TILESET);
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      "bg3d-0-lod2_3d_hell-schatten",
      "fill-opacity",
      undefined
    );
  });
});

describe("watching a tileset until its buildings are shown", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const frames = () => {
    let listener: (() => void) | null = null;
    return {
      subscribe: (check: () => void) => {
        listener = check;
        return () => {
          listener = null;
        };
      },
      frame: () => listener?.(),
      subscribed: () => listener !== null,
    };
  };

  it("reports once the buildings are drawn and loading has stayed settled", () => {
    vi.useFakeTimers();
    const source = frames();
    let drawn = false;
    let settled = false;
    const onShown = vi.fn();
    watchTilesetBuildingsShown({
      isDrawn: () => drawn,
      isSettled: () => settled,
      subscribe: source.subscribe,
      onShown,
      quietMs: 300,
    });
    source.frame();
    drawn = true;
    source.frame();
    settled = true;
    source.frame();
    vi.advanceTimersByTime(299);
    expect(onShown).not.toHaveBeenCalled();
    // no further frame: the quiet timer confirms on its own
    vi.advanceTimersByTime(1);
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(source.subscribed()).toBe(false);
  });

  it("does not report a settle that ends within the quiet period", () => {
    vi.useFakeTimers();
    const source = frames();
    let settled = true;
    const onShown = vi.fn();
    watchTilesetBuildingsShown({
      isDrawn: () => true,
      isSettled: () => settled,
      subscribe: source.subscribe,
      onShown,
      quietMs: 300,
      fallbackMs: 4000,
    });
    vi.advanceTimersByTime(200);
    // the tilted view asks for more tiles
    settled = false;
    source.frame();
    vi.advanceTimersByTime(500);
    expect(onShown).not.toHaveBeenCalled();
    settled = true;
    source.frame();
    vi.advanceTimersByTime(300);
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  it("does not report a settled tileset that has drawn nothing", () => {
    const source = frames();
    const onShown = vi.fn();
    watchTilesetBuildingsShown({
      isDrawn: () => false,
      isSettled: () => true,
      subscribe: source.subscribe,
      onShown,
    });
    source.frame();
    expect(onShown).not.toHaveBeenCalled();
  });

  it("reports after the fallback when loading never settles", () => {
    vi.useFakeTimers();
    const source = frames();
    const onShown = vi.fn();
    watchTilesetBuildingsShown({
      isDrawn: () => true,
      isSettled: () => false,
      subscribe: source.subscribe,
      onShown,
      fallbackMs: 4000,
    });
    source.frame();
    vi.advanceTimersByTime(3999);
    expect(onShown).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(source.subscribed()).toBe(false);
  });

  it("stays silent after it was stopped", () => {
    vi.useFakeTimers();
    const source = frames();
    const onShown = vi.fn();
    let settled = false;
    const stop = watchTilesetBuildingsShown({
      isDrawn: () => true,
      isSettled: () => settled,
      subscribe: source.subscribe,
      onShown,
    });
    stop();
    settled = true;
    source.frame();
    vi.advanceTimersByTime(10000);
    expect(onShown).not.toHaveBeenCalled();
  });
});
