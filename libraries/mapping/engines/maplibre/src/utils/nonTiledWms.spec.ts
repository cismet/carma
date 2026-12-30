import { describe, expect, it } from "vitest";

import { nonTiledImageFor } from "./nonTiledWms";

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
