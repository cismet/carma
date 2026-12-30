import type { Map as MaplibreMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";

import {
  attachNonTiledWmsUpdater,
  createNonTiledMetadata,
  isLoadedApartFromImages,
  nonTiledImageFor,
} from "./nonTiledWms";

const request = { url: "https://example.org/wms", layers: "parcels" };
const params = (url: string) => new URL(url).searchParams;

describe("nonTiledImageFor", () => {
  // twice as wide as high on the equator
  const box = { west: 0, south: -0.005, east: 0.02, north: 0.005 };

  it("lays one image over exactly the box, in its proportions", () => {
    const image = nonTiledImageFor(request, box, 1000);
    expect(params(image.url).get("width")).toBe("1000");
    expect(params(image.url).get("height")).toBe("500");
    expect(image.coordinates).toEqual([
      [0, 0.005],
      [0.02, 0.005],
      [0.02, -0.005],
      [0, -0.005],
    ]);
  });

  it("keeps both edges within the service's limit", () => {
    const wide = nonTiledImageFor(request, box, 9000);
    expect(params(wide.url).get("width")).toBe("2048");
    expect(params(wide.url).get("height")).toBe("1024");

    const high = { west: 0, south: -0.01, east: 0.01, north: 0.01 };
    const image = nonTiledImageFor(request, high, 2000);
    expect(params(image.url).get("width")).toBe("1024");
    expect(params(image.url).get("height")).toBe("2048");
  });
});

describe("attachNonTiledWmsUpdater", () => {
  const setup = () => {
    const listeners = new Map<string, () => void>();
    const newSource = () => ({ type: "image", updateImage: vi.fn() });
    let source = newSource();
    let west = 7;
    const map = {
      getStyle: () => ({
        layers: [
          {
            id: "parcels",
            type: "raster",
            source: "parcels",
            metadata: createNonTiledMetadata(request),
          },
        ],
      }),
      getSource: () => source,
      getBounds: () => ({
        getWest: () => west,
        getEast: () => west + 0.01,
        getSouth: () => 51,
        getNorth: () => 51.01,
      }),
      getCanvas: () => ({ clientWidth: 1000, clientHeight: 1000 }),
      on: (type: string, listener: () => void) => listeners.set(type, listener),
      off: (type: string) => listeners.delete(type),
    } as unknown as MaplibreMap;
    return {
      map,
      fire: (type: string) => listeners.get(type)?.(),
      move: () => (west += 0.01),
      current: () => source,
      rebuild: () => (source = newSource()),
    };
  };

  it("leaves a running request alone when only the style's look changes", () => {
    const { map, fire, current } = setup();
    attachNonTiledWmsUpdater(map);
    fire("styledata");
    fire("styledata");
    expect(current().updateImage).toHaveBeenCalledTimes(1);
  });

  it("asks again for a new view and for a source built anew", () => {
    const { map, fire, move, current, rebuild } = setup();
    attachNonTiledWmsUpdater(map);
    move();
    fire("moveend");
    expect(current().updateImage).toHaveBeenCalledTimes(2);
    rebuild();
    fire("styledata");
    expect(current().updateImage).toHaveBeenCalledTimes(1);
  });
});

describe("isLoadedApartFromImages", () => {
  const map = (
    sources: Array<[type: string, loaded: boolean]>,
    parsed = true
  ) =>
    ({
      style: {
        tileManagers: Object.fromEntries(
          sources.map(([type, loaded], index) => [
            index,
            { getSource: () => ({ type }), loaded: () => loaded },
          ])
        ),
      },
      getStyle: () => (parsed ? {} : undefined),
    } as unknown as MaplibreMap);

  it("does not wait for a single image", () => {
    expect(
      isLoadedApartFromImages(
        map([
          ["vector", true],
          ["image", false],
        ])
      )
    ).toBe(true);
  });

  it("waits for every other source and for the style itself", () => {
    expect(isLoadedApartFromImages(map([["raster", false]]))).toBe(false);
    expect(isLoadedApartFromImages(map([], false))).toBe(false);
  });
});
