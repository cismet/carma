// @vitest-environment jsdom

import type { StyleSpecification } from "maplibre-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  forgetSharedStyles,
  STYLE_RESOURCE_TIMEOUT_MS,
} from "./fetch-style-resource";
import { vectorStylesToMapLibreStyle } from "./styleBuilder";

vi.hoisted(() => {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: () => "blob:vitest-maplibre-worker",
  });
});

beforeEach(() => {
  forgetSharedStyles();
});

describe("vectorStylesToMapLibreStyle 3D terrain metadata", () => {
  it("marks a Mesh-tagged 3D tiles layer as the terrain provider", async () => {
    const meshStyle = {
      version: 8,
      metadata: {
        carmaConf: {
          layerInfo: { tags: ["Basis", "3D", "Mesh"] },
        },
      },
      sources: {},
      layers: [
        {
          id: "mesh-carrier",
          type: "background",
          metadata: {
            carmaConf: {
              "3d": {
                renderMode: "tiles3d",
                tilesetUrl: "https://example.test/mesh/tileset.json",
                terrainMandatory: true,
              },
            },
          },
          paint: { "background-opacity": 0 },
        },
      ],
    } as StyleSpecification;

    const { style } = await vectorStylesToMapLibreStyle({
      layers: [{ type: "vector", name: "mesh2024", style: meshStyle }],
      backgroundStyle: { version: 8, sources: {}, layers: [] },
    });

    expect(style.layers?.[0]?.metadata?.carmaConf?.["3d"]).toEqual(
      expect.objectContaining({
        renderMode: "tiles3d",
        providesTerrain: true,
      })
    );
  });

  it("does not mark a LoD2 building layer as terrain", async () => {
    const lod2Style = {
      version: 8,
      metadata: {
        carmaConf: {
          layerInfo: { tags: ["Basis", "Gebäude", "LoD2"] },
        },
      },
      sources: {},
      layers: [
        {
          id: "lod2-carrier",
          type: "background",
          metadata: {
            carmaConf: {
              "3d": {
                renderMode: "tiles3d",
                tilesetUrl: "https://example.test/lod2/tileset.json",
                terrainMandatory: true,
              },
            },
          },
          paint: { "background-opacity": 0 },
        },
      ],
    } as StyleSpecification;

    const { style } = await vectorStylesToMapLibreStyle({
      layers: [{ type: "vector", name: "lod2", style: lod2Style }],
      backgroundStyle: { version: 8, sources: {}, layers: [] },
    });

    expect(
      style.layers?.[0]?.metadata?.carmaConf?.["3d"]?.providesTerrain
    ).toBeUndefined();
  });
});

describe("vectorStylesToMapLibreStyle layer opacity", () => {
  it("fades a circle's stroke along with its fill", async () => {
    const circleStyle = {
      version: 8,
      sources: {
        points: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        },
      },
      layers: [
        {
          id: "wendehammer",
          type: "circle",
          source: "points",
          paint: {
            "circle-color": "#ffffff",
            "circle-stroke-color": "#a1a1a1",
            "circle-stroke-width": 1,
          },
        },
      ],
    } as StyleSpecification;

    const { style } = await vectorStylesToMapLibreStyle({
      layers: [
        { type: "vector", name: "stadtplan", style: circleStyle, opacity: 0.2 },
      ],
      backgroundStyle: { version: 8, sources: {}, layers: [] },
    });

    const paint = style.layers?.[0]?.paint as Record<string, unknown>;
    expect(paint["circle-opacity"]).toBeCloseTo(0.2);
    expect(paint["circle-stroke-opacity"]).toBeCloseTo(0.2);
  });
});

describe("vectorStylesToMapLibreStyle remote style deadline", () => {
  const backgroundStyle: StyleSpecification = {
    version: 8,
    sources: {},
    layers: [{ id: "background", type: "background" }],
  };
  const remoteStyle: StyleSpecification = {
    version: 8,
    sources: {},
    layers: [{ id: "remote", type: "background" }],
  };
  const layers = [
    {
      type: "vector" as const,
      name: "stalled",
      carmaLayerId: "stalled-layer",
      style: "https://styles.example.test/stalled.json",
    },
    {
      type: "vector" as const,
      name: "ready",
      carmaLayerId: "ready-layer",
      style: "https://styles.example.test/ready.json",
    },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(["connection", "body"])(
    "skips a stalled %s, retains other layers, and permits retry",
    async (stage) => {
      const stalled = new Promise<never>(() => undefined);
      const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
        if (url === layers[0].style) {
          if (stage === "connection") return stalled;
          return { ok: true, json: () => stalled };
        }
        return { ok: true, json: async () => remoteStyle };
      });
      vi.stubGlobal("fetch", fetchMock);
      let settled = false;
      const pending = vectorStylesToMapLibreStyle({
        layers,
        backgroundStyle,
      }).then((result) => {
        settled = true;
        return result;
      });

      await vi.advanceTimersByTimeAsync(STYLE_RESOURCE_TIMEOUT_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const result = await pending;
      expect(result.failedLayerIds).toEqual(["stalled-layer"]);
      expect(result.style.layers).toHaveLength(2);
      expect(result.style.layers[0].id).toBe("background");
      expect(result.style.layers[1].metadata?.["carma-layer-id"]).toBe(
        "ready-layer"
      );
      expect(vi.getTimerCount()).toBe(0);
      const options = fetchMock.mock.calls[0][1] as RequestInit;
      expect(options.signal?.aborted).toBe(true);
      expect(console.warn).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          error: expect.objectContaining({
            message: expect.stringContaining("timed out"),
          }),
        })
      );

      fetchMock.mockImplementation(async () => ({
        ok: true,
        json: async () => remoteStyle,
      }));
      const retried = await vectorStylesToMapLibreStyle({
        layers,
        backgroundStyle,
      });
      expect(retried.failedLayerIds).toEqual([]);
      expect(retried.style.layers).toHaveLength(3);
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it("clears the deadline when a style arrives without aborting it later", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      json: async () => remoteStyle,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await vectorStylesToMapLibreStyle({
      layers,
      backgroundStyle,
    });
    expect(result.failedLayerIds).toEqual([]);
    expect(result.style.layers).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(STYLE_RESOURCE_TIMEOUT_MS);
    for (const [, options] of fetchMock.mock.calls) {
      expect((options as RequestInit).signal?.aborted).toBe(false);
    }
  });
});

describe("vectorStylesToMapLibreStyle boot style", () => {
  const backgroundStyle = {
    version: 8,
    sources: {},
    layers: [],
  } as StyleSpecification;
  const styleWith = (bootStyle?: string) =>
    ({
      version: 8,
      ...(bootStyle ? { metadata: { carmaConf: { bootStyle } } } : {}),
      sources: {
        base: {
          type: "vector",
          tiles: ["https://example.test/{z}/{x}/{y}.pbf"],
        },
      },
      layers: [
        { id: "fill", type: "fill", source: "base", "source-layer": "x" },
      ],
    } as StyleSpecification);

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves a relative boot style against the style url", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => styleWith("boot.style.json"),
      }))
    );
    const { layerSources } = await vectorStylesToMapLibreStyle({
      layers: [
        {
          type: "vector",
          name: "stadtplan",
          carmaLayerId: "base",
          style: "https://example.test/stadtplan/style.json",
        },
      ],
      backgroundStyle,
    });
    expect(layerSources[0].bootStyle).toBe(
      "https://example.test/stadtplan/boot.style.json"
    );
  });

  it("keeps an absolute boot style of an inline style", async () => {
    const { layerSources } = await vectorStylesToMapLibreStyle({
      layers: [
        {
          type: "vector",
          name: "inline",
          carmaLayerId: "base",
          style: styleWith("https://example.test/boot.json"),
        },
      ],
      backgroundStyle,
    });
    expect(layerSources[0].bootStyle).toBe("https://example.test/boot.json");
  });

  it("records no boot style when the style names none", async () => {
    const { layerSources } = await vectorStylesToMapLibreStyle({
      layers: [
        {
          type: "vector",
          name: "inline",
          carmaLayerId: "base",
          style: styleWith(),
        },
      ],
      backgroundStyle,
    });
    expect(layerSources[0]).not.toHaveProperty("bootStyle");
  });
});

describe("getVectorMapping WMS capabilities fetch", () => {
  const capabilitiesUrl =
    "https://wms.example.org/?SERVICE=WMS&REQUEST=GetCapabilities";
  const vectorStyles = [
    {
      name: "a",
      style: { version: 8, sources: {}, layers: [] } as StyleSpecification,
      layer: `lyr@${capabilitiesUrl}`,
    },
  ];

  // the cache=forced answer is kept per module instance, so every case loads
  // a fresh one
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    window.location.hash = "";
  });

  const fetchWithHash = async (hash: string) => {
    window.location.hash = hash;
    const fetchMock = vi.fn(async () => ({
      ok: true,
      text: async () => "<WMS_Capabilities/>",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { getVectorMapping } = await import("./styleBuilder");
    await getVectorMapping(vectorStyles);
    return fetchMock;
  };

  it("asks the http cache with cache=forced", async () => {
    const fetchMock = await fetchWithHash("#/outlet?cache=forced");
    expect(fetchMock).toHaveBeenCalledWith(capabilitiesUrl, {
      cache: "force-cache",
      signal: expect.any(AbortSignal),
    });
  });

  it("keeps the default cache mode without cache=forced", async () => {
    const fetchMock = await fetchWithHash("#/outlet?ff=ng");
    expect(fetchMock).toHaveBeenCalledWith(capabilitiesUrl, {
      signal: expect.any(AbortSignal),
    });
  });
});

describe("vectorStylesToMapLibreStyle beneath a base raster layer", () => {
  const backgroundStyle: StyleSpecification = {
    version: 8,
    sources: {},
    layers: [
      { id: "r1", type: "background" },
      { id: "r2", type: "background" },
    ],
  };
  const vectorStyle = {
    version: 8,
    sources: {
      points: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
    },
    layers: [
      {
        id: "vector-fill",
        type: "circle",
        source: "points",
        paint: { "circle-color": "#ffffff" },
      },
    ],
  } as StyleSpecification;

  // base layers by their id, added layers by the host layer id they carry
  const drawingOrder = (style: StyleSpecification) =>
    (style.layers ?? []).map(
      (layer) => layer.metadata?.["carma-layer-id"] ?? layer.id
    );

  it("draws the vector layer between the base layers when beneathBaseLayerId is set", async () => {
    const { style } = await vectorStylesToMapLibreStyle({
      layers: [
        {
          type: "vector",
          name: "stadtplan",
          carmaLayerId: "stadtplan-ohne-schrift",
          style: vectorStyle,
          beneathBaseLayerId: "r2",
        },
      ],
      backgroundStyle,
    });

    expect(drawingOrder(style)).toEqual(["r1", "stadtplan-ohne-schrift", "r2"]);
  });

  it("appends the vector layer after all base layers without beneathBaseLayerId", async () => {
    const { style } = await vectorStylesToMapLibreStyle({
      layers: [
        {
          type: "vector",
          name: "stadtplan",
          carmaLayerId: "stadtplan-ohne-schrift",
          style: vectorStyle,
        },
      ],
      backgroundStyle,
    });

    expect(drawingOrder(style)).toEqual(["r1", "r2", "stadtplan-ohne-schrift"]);
  });
});

describe("vectorStylesToMapLibreStyle raster layers", () => {
  const wms = {
    type: "wmts" as const,
    url: "https://example.test/wms",
    layers: "raster",
    transparent: true,
  };
  const markersOf = async (layer: Record<string, unknown>) => {
    const { style } = await vectorStylesToMapLibreStyle({
      layers: [{ ...wms, ...layer }],
      backgroundStyle: { version: 8, sources: {}, layers: [] },
    });
    return style.layers.map(
      (styleLayer) =>
        (styleLayer.metadata as Record<string, unknown>)["carma-layer-id"]
    );
  };

  it("carry the catalog id, tiled or not", async () => {
    expect(await markersOf({ carmaLayerId: "catalog:raster" })).toEqual([
      "catalog:raster",
    ]);
    expect(
      await markersOf({ carmaLayerId: "catalog:raster", nonTiled: true })
    ).toEqual(["catalog:raster"]);
  });

  it("carry none when the host names none", async () => {
    expect(await markersOf({})).toEqual([undefined]);
  });
});
