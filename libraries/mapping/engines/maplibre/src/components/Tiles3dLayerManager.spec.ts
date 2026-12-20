// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { TextureColorCorrection } from "@carma-commons/resources";

import {
  resolveTiles3dErrorTarget,
  resolveTiles3dConfig,
  Tiles3dLayerManager,
  withTilesetColorCorrection,
} from "./Tiles3dLayerManager";
import type { Tiles3dConfig } from "./Tiles3dLayerManager";
import { getTiles3dPickTargets } from "../lib/runtime/integrations/tiles3d-pick-registry";
import { threeTilesRuntimeModule } from "../lib/runtime/integrations/tiles-runtime-loaders";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

// The shipped styles are read at run time on purpose. A static import would
// make this library depend on the geoportal app and the stories playground in
// the Nx project graph, inverting the package layering and closing a
// build cycle. The assertion still compares the real files, not a copy.
const findRepositoryRoot = (start: string): string => {
  let directory = start;
  while (!existsSync(resolve(directory, "nx.json"))) {
    const parent = dirname(directory);
    if (parent === directory) throw new Error("repository root not found");
    directory = parent;
  }
  return directory;
};
const repositoryRoot = findRepositoryRoot(process.cwd());
const readShippedStyle = (relativePath: string) =>
  JSON.parse(readFileSync(resolve(repositoryRoot, relativePath), "utf8"));
const geoportalMeshStyle = readShippedStyle(
  "apps/geoportal/public/data/mesh2024-cesium-parity.style.json"
);
const storyMeshStyle = readShippedStyle(
  "playgrounds/stories/src/stories/mapping/maplibre/data/mesh2024-cesium-parity.style.json"
);

vi.hoisted(() => {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: () => "blob:vitest-maplibre-worker",
  });
});

const mocks = vi.hoisted(() => ({
  map: {
    style: {},
    _removed: false,
    getCenter: () => ({ lng: 7.15, lat: 51.25 }),
    getTerrain: () => null,
    getSource: () => ({}),
    setTerrain: vi.fn(),
    isMoving: () => false,
    on: vi.fn(),
    off: vi.fn(),
  },
  buildRuntime: vi.fn(),
  addRuntime: vi.fn(),
  removeRuntime: vi.fn(),
}));

vi.mock("../contexts/LibreContext", () => ({
  useLibreContext: () => ({ map: mocks.map }),
}));
vi.mock("../lib/runtime/integrations/three-tiles-runtime", () => ({
  buildThreeTilesRuntime: mocks.buildRuntime,
}));
vi.mock("../lib/runtime/integrations/shared-three-scene-registry", () => ({
  acquireSharedThreeScene: () => ({
    layer: {
      addRuntime: mocks.addRuntime,
      hasRuntime: () => true,
      removeRuntime: mocks.removeRuntime,
    },
    setLocationLabelColor: vi.fn(),
    release: vi.fn(),
  }),
}));
vi.mock(
  "../lib/runtime/integrations/shared-three-scene-content-registry",
  () => ({
    notifySharedThreeSceneContentChanged: vi.fn(),
    notifySharedThreeSceneRequestStateChanged: vi.fn(),
    registerSharedThreeSceneRuntime: () => () => undefined,
  })
);
vi.mock("../utils/threeDPresence", () => ({
  add3dPresence: vi.fn(),
  remove3dPresence: vi.fn(),
}));

const buildFakeRuntime = (id: string) => ({
  scene: { id, isMainViewReady: vi.fn(() => false) },
  appearance: {
    setOpacity: vi.fn(),
    setOutlineVisible: vi.fn(),
    setOutlineStyle: vi.fn(),
    setCutout: vi.fn(),
    setDepthTolerance: vi.fn(),
  },
  loading: {
    setErrorTarget: vi.fn(),
    setTilesetMinResolution: vi.fn(),
    setCacheBudget: vi.fn(),
    getRequestDemand: vi.fn(() => 1),
  },
  picking: {
    raycast: vi.fn(() => null),
    highlight: vi.fn(),
    unhighlight: vi.fn(),
  },
});

const baseConfig: Tiles3dConfig = {
  renderMode: "tiles3d",
  tilesetUrl: "https://tiles.test/mesh/tileset.json",
  errorTarget: 4,
  providesTerrain: true,
};

const renderManager = (config: Tiles3dConfig, layerOpacity?: number) =>
  createElement(Tiles3dLayerManager, { config, layerOpacity });

describe("withTilesetColorCorrection", () => {
  const url = "https://tiles.example.test/tileset.json";
  const hostCorrection: TextureColorCorrection = {
    gamma: [1.25, 1.25, 1.23],
    blackPoint: [0, 0, 0],
    whitePoint: [0.9, 0.9, 0.92],
    saturation: 1,
  };
  const corrections = { [url]: hostCorrection };

  it("fills in the host's correction for a style that declares none", () => {
    const config: Tiles3dConfig = { renderMode: "tiles3d", tilesetUrl: url };
    expect(withTilesetColorCorrection(config, corrections)).toEqual({
      ...config,
      colorCorrection: hostCorrection,
    });
  });

  it("keeps a style's own correction", () => {
    const own: TextureColorCorrection = { ...hostCorrection, saturation: 0.8 };
    const config: Tiles3dConfig = {
      renderMode: "tiles3d",
      tilesetUrl: url,
      colorCorrection: own,
    };
    expect(withTilesetColorCorrection(config, corrections)).toBe(config);
  });

  it("returns the same config when no entry matches its URL", () => {
    const config: Tiles3dConfig = {
      renderMode: "tiles3d",
      tilesetUrl: "https://other.example.test/tileset.json",
    };
    expect(withTilesetColorCorrection(config, corrections)).toBe(config);
    expect(withTilesetColorCorrection(config, undefined)).toBe(config);
  });
});

describe("resolveTiles3dErrorTarget", () => {
  it("uses a 4 px target for a regular 3D tiles mesh", () => {
    expect(resolveTiles3dErrorTarget({})).toBe(4);
  });

  it("keeps an explicit style target", () => {
    expect(resolveTiles3dErrorTarget({ errorTarget: 1.25 })).toBe(1.25);
  });
});

describe("resolveTiles3dConfig", () => {
  const legacy: Tiles3dConfig = {
    renderMode: "tiles3d",
    tilesetUrl: "https://tiles.test/mesh/tileset.json",
    terrainMandatory: true,
  };

  it("completes a legacy mesh style with the mesh loading defaults", () => {
    expect(resolveTiles3dConfig({ ...legacy, providesTerrain: true })).toEqual({
      ...legacy,
      providesTerrain: true,
      errorTarget: 6,
      baseErrorTarget: 16,
      tilesetMinResolutionPx: 0,
      baseCoverageMemoryShare: 0.1,
      basemap: "labels",
      outline: true,
      diagnostics: false,
      shadowBuildingStyle: false,
    });
  });

  it("leaves the mesh strategy off for a tileset that provides no terrain", () => {
    const resolved = resolveTiles3dConfig(legacy);
    expect(resolved.baseErrorTarget).toBeUndefined();
    expect(resolved.tilesetMinResolutionPx).toBeUndefined();
    expect(resolved.errorTarget).toBe(4);
  });

  it.each([
    ["low", 16],
    ["standard", 12],
    ["high", 6],
  ] as const)(
    "resolves %s without overriding explicit quality fields",
    (qualityProfile, errorTarget) => {
      const config = { ...legacy, providesTerrain: true, qualityProfile };
      expect(resolveTiles3dConfig(config)).toMatchObject({
        errorTarget,
        baseErrorTarget: 12,
        tilesetMinResolutionPx: 0,
        baseCoverageMemoryShare: 0.1,
      });
      expect(
        resolveTiles3dConfig({
          ...config,
          errorTarget: 4,
          baseErrorTarget: 8,
          tilesetMinResolutionPx: 0,
          baseCoverageMemoryShare: 0.15,
        })
      ).toMatchObject({
        errorTarget: 4,
        baseErrorTarget: 8,
        tilesetMinResolutionPx: 0,
        baseCoverageMemoryShare: 0.15,
      });
      expect(
        resolveTiles3dConfig({ ...config, providesTerrain: false })
      ).toMatchObject({
        errorTarget: 4,
        baseErrorTarget: undefined,
        tilesetMinResolutionPx: undefined,
      });
    }
  );

  it("keeps explicit values, including the zero that defers to the entry hint", () => {
    const resolved = resolveTiles3dConfig({
      ...legacy,
      providesTerrain: true,
      errorTarget: 6,
      baseErrorTarget: 12,
      tilesetMinResolutionPx: 0,
      basemap: "none",
      outline: false,
      diagnostics: true,
      shadowBuildingStyle: true,
    });
    expect(resolved).toMatchObject({
      errorTarget: 6,
      baseErrorTarget: 12,
      tilesetMinResolutionPx: 0,
      basemap: "none",
      outline: false,
      diagnostics: true,
      shadowBuildingStyle: true,
    });
  });
});

describe("Tiles3dLayerManager", () => {
  // The manager waits for the lazily loaded runtime module. Load the mocked
  // module once up front so every render finds it resident and mounts at once.
  beforeAll(async () => {
    await threeTilesRuntimeModule.load();
  });
  beforeEach(() => {
    mocks.buildRuntime.mockReset();
    mocks.addRuntime.mockReset();
    mocks.removeRuntime.mockReset();
    mocks.map.setTerrain.mockReset();
    mocks.buildRuntime.mockImplementation((id: string) => buildFakeRuntime(id));
  });
  afterEach(() => {
    cleanup();
  });

  it("preserves the ad-hoc mesh metadata in both hosts and forwards its loading hints", () => {
    expect(storyMeshStyle).toEqual(geoportalMeshStyle);
    const metadata = geoportalMeshStyle.metadata.carmaConf["3d"];
    expect(metadata.entry.levels.length).toBeGreaterThan(0);
    // The reference file declares the tuned base target and leaves the rest
    // to the defaults, so a legacy style and this one share every other value.
    expect(metadata).toMatchObject({ errorTarget: 6, baseErrorTarget: 12 });
    expect(metadata).not.toHaveProperty("tilesetMinResolutionPx");
    // Use the normal draped host to inspect creation synchronously; standalone
    // mounting adds a DEM lookup but must pass the same hierarchy hints.
    render(renderManager({ ...metadata, basemap: "labels" } as Tiles3dConfig));
    expect(mocks.buildRuntime.mock.calls[0]?.[3]).toMatchObject({
      entry: metadata.entry,
      providesTerrain: metadata.providesTerrain,
      baseErrorTargetPixels: metadata.baseErrorTarget,
      colorCorrection: metadata.colorCorrection,
    });
    const runtime = mocks.buildRuntime.mock.results[0]?.value as ReturnType<
      typeof buildFakeRuntime
    >;
    expect(runtime.loading.setErrorTarget).toHaveBeenLastCalledWith(6, 12);
    expect(runtime.loading.setTilesetMinResolution).toHaveBeenLastCalledWith(
      null,
      0.1
    );
  });

  it("forwards independent cold image and handover targets from configuration", () => {
    render(
      renderManager({
        ...baseConfig,
        providesTerrain: true,
        firstImageErrorTarget: 96,
        baseErrorTarget: 24,
        handoverErrorTarget: 8,
        errorTarget: 4,
      })
    );
    expect(mocks.buildRuntime.mock.calls[0]?.[3]).toMatchObject({
      firstImageErrorTargetPixels: 96,
      baseErrorTargetPixels: 24,
      handoverErrorTargetPixels: 8,
    });
    const runtime = mocks.buildRuntime.mock.results[0]?.value as ReturnType<
      typeof buildFakeRuntime
    >;
    expect(runtime.loading.setErrorTarget).toHaveBeenLastCalledWith(4, 24);
  });
  it("updates initial and residual targets without replacing the tile pool", () => {
    const { rerender } = render(renderManager(baseConfig));
    const runtime = mocks.buildRuntime.mock.results[0]?.value as ReturnType<
      typeof buildFakeRuntime
    >;
    // A terrain-providing style without a residual resolution gets the default.
    expect(runtime.loading.setTilesetMinResolution).toHaveBeenLastCalledWith(
      null,
      0.1
    );
    rerender(
      renderManager({
        ...baseConfig,
        baseErrorTarget: 12,
        tilesetMinResolutionPx: 2048,
      })
    );
    expect(runtime.loading.setErrorTarget).toHaveBeenLastCalledWith(4, 12);
    expect(runtime.loading.setTilesetMinResolution).toHaveBeenLastCalledWith(
      2048,
      0.1
    );
    rerender(
      renderManager({
        ...baseConfig,
        baseErrorTarget: 16,
        tilesetMinResolutionPx: 4096,
        baseCoverageMemoryShare: 0.15,
      })
    );
    expect(runtime.loading.setErrorTarget).toHaveBeenLastCalledWith(4, 16);
    expect(runtime.loading.setTilesetMinResolution).toHaveBeenLastCalledWith(
      4096,
      0.15
    );
    rerender(renderManager({ ...baseConfig, tilesetMinResolutionPx: 0 }));
    expect(runtime.loading.setTilesetMinResolution).toHaveBeenLastCalledWith(
      null,
      0.1
    );
    expect(mocks.buildRuntime).toHaveBeenCalledOnce();
  });

  it("applies target, opacity, outline and cache changes through the setters without a rebuild", () => {
    const { rerender } = render(renderManager(baseConfig, 1));
    expect(mocks.buildRuntime).toHaveBeenCalledOnce();
    const runtime = mocks.buildRuntime.mock.results[0]?.value as ReturnType<
      typeof buildFakeRuntime
    >;
    // The base target defaults for a terrain-providing tileset.
    expect(runtime.loading.setErrorTarget).toHaveBeenLastCalledWith(4, 16);
    expect(mocks.addRuntime).toHaveBeenCalledWith(runtime.scene);

    rerender(renderManager({ ...baseConfig, errorTarget: 1 }, 1));
    expect(mocks.buildRuntime).toHaveBeenCalledOnce();
    expect(runtime.loading.setErrorTarget).toHaveBeenLastCalledWith(1, 16);

    rerender(
      renderManager({ ...baseConfig, errorTarget: 1, opacity: 0.5 }, 0.5)
    );
    expect(mocks.buildRuntime).toHaveBeenCalledOnce();
    expect(runtime.appearance.setOpacity).toHaveBeenLastCalledWith(0.25);

    rerender(
      renderManager(
        {
          ...baseConfig,
          errorTarget: 1,
          opacity: 0.5,
          cacheBudgetBytes: 256 * 1024 ** 2,
          cacheOverflowBytes: 64 * 1024 ** 2,
        },
        0.5
      )
    );
    expect(mocks.buildRuntime).toHaveBeenCalledOnce();
    expect(runtime.loading.setCacheBudget).toHaveBeenLastCalledWith(
      256 * 1024 ** 2,
      {
        overflowBytes: 64 * 1024 ** 2,
      }
    );

    rerender(
      renderManager(
        {
          ...baseConfig,
          errorTarget: 1,
          opacity: 0.5,
          outline: false,
          outlineColor: "#ff0000",
          outlineOpacity: 0.3,
        },
        0.5
      )
    );
    expect(mocks.buildRuntime).toHaveBeenCalledOnce();
    expect(runtime.appearance.setOutlineVisible).toHaveBeenLastCalledWith(
      false
    );
    expect(runtime.appearance.setOutlineStyle).toHaveBeenLastCalledWith({
      color: "#ff0000",
      opacity: 0.3,
    });
    expect(mocks.removeRuntime).not.toHaveBeenCalled();
  });

  it("rebuilds the runtime for another tileset or terrain role", () => {
    const { rerender } = render(renderManager(baseConfig));
    const first = mocks.buildRuntime.mock.results[0]?.value as ReturnType<
      typeof buildFakeRuntime
    >;

    rerender(
      renderManager({
        ...baseConfig,
        tilesetUrl: "https://tiles.test/other/tileset.json",
      })
    );
    expect(mocks.buildRuntime).toHaveBeenCalledTimes(2);
    expect(mocks.removeRuntime).toHaveBeenCalledWith(first.scene.id);

    rerender(
      renderManager({
        ...baseConfig,
        tilesetUrl: "https://tiles.test/other/tileset.json",
        providesTerrain: false,
      })
    );
    expect(mocks.buildRuntime).toHaveBeenCalledTimes(3);
  });

  it("keeps MapLibre terrain active while Three owns the visible ground", () => {
    const { unmount } = render(renderManager(baseConfig));

    expect(mocks.map.setTerrain).toHaveBeenCalledWith({
      source: expect.any(String),
      exaggeration: 1,
    });
    unmount();
    expect(mocks.map.setTerrain).toHaveBeenCalledTimes(1);
  });

  it("tells the host once the buildings are shown, and again when they go", () => {
    vi.useFakeTimers();
    mocks.buildRuntime.mockImplementation((id: string) => {
      const runtime = buildFakeRuntime(id);
      runtime.scene.isMainViewReady.mockReturnValue(true);
      runtime.loading.getRequestDemand.mockReturnValue(0);
      return runtime;
    });
    const onBuildingsShownChange = vi.fn();
    const { unmount } = render(
      createElement(Tiles3dLayerManager, {
        config: baseConfig,
        onBuildingsShownChange,
      })
    );
    expect(onBuildingsShownChange).not.toHaveBeenCalled();

    vi.advanceTimersByTime(300);
    expect(onBuildingsShownChange).toHaveBeenCalledWith(
      baseConfig.tilesetUrl,
      true
    );

    unmount();
    expect(onBuildingsShownChange).toHaveBeenLastCalledWith(
      baseConfig.tilesetUrl,
      false
    );
    vi.useRealTimers();
  });

  it("offers the tileset to the click handler for as long as it is mounted", () => {
    const map = mocks.map as unknown as Parameters<
      typeof getTiles3dPickTargets
    >[0];
    const { unmount } = render(renderManager(baseConfig));
    const runtime = mocks.buildRuntime.mock.results[0]?.value as ReturnType<
      typeof buildFakeRuntime
    >;

    const targets = getTiles3dPickTargets(map);
    expect(targets).toHaveLength(1);
    expect(targets[0]?.tilesetUrl).toBe(baseConfig.tilesetUrl);
    targets[0]?.raycast(10, 20);
    expect(runtime.picking.raycast).toHaveBeenCalledWith(10, 20);

    unmount();
    expect(getTiles3dPickTargets(map)).toHaveLength(0);
    expect(runtime.picking.unhighlight).toHaveBeenCalled();
  });
});
