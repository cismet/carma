import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Layer } from "@carma-mapping/layers";

const state = vi.hoisted(() => ({
  layers: [] as unknown[],
  pathname: "/",
  search: "",
  shadow: undefined as Record<string, unknown> | undefined,
  navigating: false,
  backgroundOptions: [] as Array<Record<string, unknown>>,
  layerOptions: [] as unknown[],
  measurement3dServices: null as object | null,
  libre3d: false,
  libre3dTransition: false,
  selected3d: {} as Record<string, number>,
  background3dOpacityByCategory: {} as Record<string, number>,
  background3dMainOpacity: 1,
  drawnBackgrounds: [] as unknown[],
  backgroundVisible: true,
  hold2dBase: false,
  // the base maps draw one marker layer each, to see their order
  baseMarkers: false,
  dispatched: [] as unknown[],
  meshGround: undefined as string | undefined,
  groundAskedFor: [] as unknown[],
}));

const category3d = vi.hoisted(() => ({
  id: "background",
  libre3d: [
    {
      base: "base-a",
      styles: ["models-a"],
      shadowStyles: ["models-a-shadow"],
      semanticIdentifier: "lod2",
      opacity: 0.9,
    },
    { base: "base-b", styles: ["models-b"] },
    { styles: ["models-c"] },
    { styles: ["models-mesh"], coversBase: true },
  ],
}));

vi.mock("react-redux", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-redux")>()),
  useSelector: (select: () => unknown) => select(),
  useDispatch: () => (action: unknown) => state.dispatched.push(action),
}));
vi.mock("./useMeshGroundStyle", () => ({
  useMeshGroundStyle: (styles: unknown) => {
    state.groundAskedFor.push(styles);
    return state.meshGround;
  },
}));
vi.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: state.pathname, search: state.search }),
}));
vi.mock("../../store/slices/mapping", () => ({
  getLayers: () => state.layers,
  getBackgroundLayer: () => ({
    id: "background",
    visible: state.backgroundVisible,
  }),
  getSelected3dByCategory: () => state.selected3d,
  getBackground3dOpacityByCategory: () => state.background3dOpacityByCategory,
  getBackground3dMainOpacity: () => state.background3dMainOpacity,
}));
vi.mock("../../store/slices/ui", () => ({
  getLibre3d: () => state.libre3d,
  getLibre3dTransition: () => state.libre3dTransition,
  getLibre3dHold2dBase: () => state.hold2dBase,
  setLibre3dHold2dBase: (payload: boolean) => ({ type: "hold2dBase", payload }),
}));
vi.mock("../../config/app.config", () => ({
  MAP_BACKGROUND_COLOR: "#d8dde3",
}));
vi.mock("../../config/backgroundConfig", () => ({
  backgroundConfig: { namedLayers: {}, categories: [category3d] },
  findBackgroundCategory: () => category3d,
  getLibre3dOption: (category: typeof category3d | undefined, index = 0) =>
    category?.libre3d[index] ?? category?.libre3d[0],
  toBackgroundLayer: (id: string) => ({ id, layers: id }),
}));
vi.mock("@carma-mapping/addons", async () => {
  // Keep the real route rules without loading the addon barrel.
  const { conditionRouteOf, isShownByCondition } = await vi.importActual<
    typeof import("../../../../../../../libraries/mapping/addons/src/addons/ConditionalLayer")
  >(
    "../../../../../../../libraries/mapping/addons/src/addons/ConditionalLayer"
  );
  return {
    conditionRouteOf,
    isShownByCondition,
    useAddonState: () => [state.shadow],
    useMeasurement3dRuntimeServices: () => state.measurement3dServices,
    useRouteNavigation: () => ({ navigating: state.navigating }),
  };
});
vi.mock(
  "../../components/GeoportalMap/geoportalBackgroundToLibreLayers",
  () => ({
    geoportalBackgroundToLibreLayers: (
      backgroundLayer: { id: string; layers?: string; visible: boolean },
      _namedLayers: unknown,
      options: Record<string, unknown>
    ) => {
      state.drawnBackgrounds.push(backgroundLayer);
      state.backgroundOptions.push(options);
      if (
        !state.baseMarkers ||
        !backgroundLayer.visible ||
        options.standaloneMeshOnly
      ) {
        return [];
      }
      return [
        {
          name: `base:${backgroundLayer.layers ?? "2d"}`,
          carmaLayerId: backgroundLayer.id,
        },
      ];
    },
  })
);
vi.mock(
  "../../components/GeoportalMap/geoportalLayersToLibreLayers",
  async () => {
    const actual = await vi.importActual<
      typeof import("../../components/GeoportalMap/geoportalLayersToLibreLayers")
    >("../../components/GeoportalMap/geoportalLayersToLibreLayers");
    return {
      ...actual,
      geoportalLayersToLibreLayers: (
        layers: Layer[],
        options?: { skip3dMeasurementSets?: boolean; on3dMap?: boolean }
      ) => {
        state.layerOptions.push(options);
        return layers.map((layer) => ({ id: layer.id }));
      },
    };
  }
);

import { useLibreLayers } from "./useLibreLayers";

const bridgeMask = {
  id: "buga-bruecke",
  title: "Brückenmaske",
  visible: true,
  tools: [
    {
      addon: "conditionalLayer",
      config: { showWhen: [{ param: "mask", value: "buga-bruecke" }] },
    },
  ],
} as unknown as Layer;

const standaloneMesh = {
  id: "mesh",
  title: "Mesh",
  visible: true,
  props: { style: { metadata: { carmaConf: { "3d": { basemap: "none" } } } } },
} as unknown as Layer;

const pmShowMesh = {
  ...standaloneMesh,
  id: "pm-show-mesh",
  tools: [
    { addon: "conditionalLayer", config: { showWhen: [{ route: "pm-show" }] } },
  ],
} as unknown as Layer;

const drawnLayers = () => renderHook(() => useLibreLayers()).result.current;
const drawnNames = () =>
  drawnLayers().map((layer) => {
    // the models by their style, the base maps and the cover by their name
    const { name, style } = layer as { name?: string; style?: unknown };
    return typeof style === "string" ? style : name;
  });
const carmaLayerIdOf = (name: string) =>
  (
    renderHook(() => useLibreLayers()).result.current.find(
      (layer) => (layer as { name?: string }).name === name
    ) as { carmaLayerId?: string } | undefined
  )?.carmaLayerId;

const drawnIds = () =>
  renderHook(() => useLibreLayers()).result.current.map(
    (layer) => (layer as { id: string }).id
  );
const lastBackgroundOptions = () =>
  state.backgroundOptions[state.backgroundOptions.length - 1];

describe("useLibreLayers with conditional layers", () => {
  beforeEach(() => {
    state.layers = [];
    state.pathname = "/";
    state.search = "";
    state.shadow = undefined;
    state.navigating = false;
    state.backgroundOptions = [];
    state.layerOptions = [];
    state.measurement3dServices = null;
    state.libre3d = false;
    state.libre3dTransition = false;
    state.selected3d = {};
    state.background3dOpacityByCategory = {};
    state.background3dMainOpacity = 1;
    state.drawnBackgrounds = [];
    state.backgroundVisible = true;
    state.hold2dBase = false;
    state.baseMarkers = false;
    state.dispatched = [];
    state.meshGround = undefined;
    state.groundAskedFor = [];
  });

  it("draws the ground the mesh names beneath it, with the mesh's opacity", () => {
    state.libre3d = true;
    state.selected3d = { background: 2 };
    state.background3dMainOpacity = 0.5;
    state.meshGround = "ground-c";
    const { result } = renderHook(() => useLibreLayers());

    expect(state.groundAskedFor.at(-1)).toEqual(["models-c"]);
    expect(result.current).toEqual([
      expect.objectContaining({
        name: "bg3d-ground",
        style: "ground-c",
        opacity: 0.5,
      }),
      expect.objectContaining({ style: "models-c", opacity: 0.5 }),
    ]);

    state.backgroundVisible = false;
    expect(renderHook(() => useLibreLayers()).result.current).toEqual([]);
  });

  it("asks for no ground where the 3D option has a base map", () => {
    state.libre3d = true;
    renderHook(() => useLibreLayers());

    expect(state.groundAskedFor.at(-1)).toBeUndefined();
  });

  it("hides the 3D models with the background", () => {
    state.libre3d = true;
    state.backgroundVisible = false;

    expect(renderHook(() => useLibreLayers()).result.current).toEqual([]);
  });

  it("draws the 3D models at their default, then at their slider times the main slider", () => {
    state.libre3d = true;
    const models = () => renderHook(() => useLibreLayers()).result.current;
    const lastBaseOpacity = () =>
      (state.drawnBackgrounds.at(-1) as { opacity: number }).opacity;

    expect(models()).toEqual([
      expect.objectContaining({ style: "models-a", opacity: 0.9 }),
    ]);
    expect(lastBaseOpacity()).toBe(1);

    state.background3dOpacityByCategory = { background: 0.4 };
    state.background3dMainOpacity = 0.5;
    expect(models()).toEqual([
      expect.objectContaining({ style: "models-a", opacity: 0.2 }),
    ]);
    expect(lastBaseOpacity()).toBe(0.5);
  });

  it("draws the LoD2 buildings half transparent over the 2D base map while navigating", () => {
    state.baseMarkers = true;
    expect(drawnNames()).toEqual(["base:2d"]);

    state.navigating = true;
    expect(drawnNames()).toEqual(["base:2d", "models-a"]);
    expect(drawnLayers().at(-1)).toEqual(
      expect.objectContaining({ name: "navigation-bg3d-0", opacity: 0.5 })
    );
  });

  it("fades the LoD2 buildings of the 3D view while navigating, but no mesh", () => {
    state.libre3d = true;
    state.navigating = true;
    state.background3dOpacityByCategory = { background: 0.8 };
    expect(drawnLayers()).toEqual([
      expect.objectContaining({ style: "models-a", opacity: 0.5 }),
    ]);

    state.selected3d = { background: 2 };
    expect(drawnLayers()).toEqual([
      expect.objectContaining({ style: "models-c", opacity: 0.8 }),
    ]);
  });

  it("draws the 3D base map from the first frame of entering 3D", () => {
    state.libre3d = true;
    state.libre3dTransition = true;
    renderHook(() => useLibreLayers());

    expect(state.drawnBackgrounds.at(-1)).toEqual(
      expect.objectContaining({ id: "background", layers: "base-a" })
    );
  });

  it("draws only the 3D base map when entering 3D from a link", () => {
    state.baseMarkers = true;
    state.libre3d = true;
    state.libre3dTransition = true;

    expect(drawnNames()).toEqual(["base:base-a", "models-a"]);
  });

  it("keeps the 2D base map on top of the loading 3D one when the 3D button enters", () => {
    state.baseMarkers = true;
    state.libre3d = true;
    state.libre3dTransition = true;
    state.hold2dBase = true;

    expect(drawnNames()).toEqual([
      "base:base-a",
      "bg-libre3d-handover-cover",
      "base:2d",
      "models-a",
    ]);
    // the models read their opacity from the first layer of the background
    expect(carmaLayerIdOf("base:base-a")).toBe("background");
    expect(carmaLayerIdOf("base:2d")).not.toBe("background");
    expect(state.dispatched).toEqual([]);

    state.hold2dBase = false;
    expect(drawnNames()).toEqual(["base:base-a", "models-a"]);
  });

  it("keeps the 3D base map on top of the loading 2D one while leaving 3D", () => {
    state.baseMarkers = true;
    state.libre3dTransition = true;

    expect(drawnNames()).toEqual([
      "base:2d",
      "bg-libre3d-handover-cover",
      "base:base-a",
      "models-a",
    ]);
    expect(carmaLayerIdOf("base:2d")).not.toBe("background");
    expect(carmaLayerIdOf("base:base-a")).toBe("background");
  });

  it("drops the 3D button's hold when there is no base map to switch", () => {
    state.baseMarkers = true;
    state.libre3d = true;
    state.libre3dTransition = true;
    state.hold2dBase = true;

    // an option without a base map of its own
    state.selected3d = { background: 2 };
    expect(drawnNames()).toEqual(["models-c"]);
    expect(state.dispatched).toEqual([{ type: "hold2dBase", payload: false }]);

    // no base map at all
    state.dispatched = [];
    state.selected3d = {};
    state.backgroundVisible = false;
    expect(drawnNames()).toEqual([]);
    expect(state.dispatched).toEqual([{ type: "hold2dBase", payload: false }]);
  });

  it("draws the 2D background once the way back to 2D is over", () => {
    renderHook(() => useLibreLayers());

    expect(state.drawnBackgrounds.at(-1)).toEqual({
      id: "background",
      visible: true,
    });
  });

  it("draws the picked 3D option's base map and models in place of the 2D one", () => {
    const styles = () =>
      renderHook(() => useLibreLayers()).result.current.map(
        (layer) => (layer as { style?: string }).style
      );
    const lastBase = () =>
      (state.drawnBackgrounds.at(-1) as { layers: string }).layers;

    state.libre3d = true;
    expect(styles()).toEqual(["models-a"]);
    expect(lastBase()).toBe("base-a");

    state.selected3d = { background: 1 };
    expect(styles()).toEqual(["models-b"]);
    expect(lastBase()).toBe("base-b");

    // an option without a base map draws only its models
    state.selected3d = { background: 2 };
    const drawnBefore = state.drawnBackgrounds.length;
    expect(styles()).toEqual(["models-c"]);
    expect(state.drawnBackgrounds.length).toBe(drawnBefore);
  });

  it("draws the option's shadow styles while shadows are on", () => {
    state.libre3d = true;
    const styles = () =>
      renderHook(() => useLibreLayers()).result.current.map(
        (layer) => (layer as { style?: string }).style
      );

    state.shadow = { enabled: true };
    expect(styles()).toEqual(["models-a-shadow"]);

    state.shadow = { enabled: false };
    expect(styles()).toEqual(["models-a"]);

    // an option without shadow styles keeps its own
    state.shadow = { enabled: true };
    state.selected3d = { background: 1 };
    expect(styles()).toEqual(["models-b"]);
  });

  it("tells the layer conversion whether rasters lie on the 3D map", () => {
    drawnIds();
    expect(state.layerOptions.at(-1)).toMatchObject({ on3dMap: false });
    state.libre3d = true;
    drawnIds();
    expect(state.layerOptions.at(-1)).toMatchObject({ on3dMap: true });
    // a mesh covers the map
    state.selected3d = { background: 3 };
    drawnIds();
    expect(state.layerOptions.at(-1)).toMatchObject({ on3dMap: false });
  });

  it("leaves saved 3D measurement sets to the 3D measurement only while its runtime draws them", () => {
    drawnIds();
    expect(state.layerOptions.at(-1)).toMatchObject({
      skip3dMeasurementSets: false,
    });
    state.measurement3dServices = {};
    drawnIds();
    expect(state.layerOptions.at(-1)).toMatchObject({
      skip3dMeasurementSets: true,
    });
  });

  it("replaces the background's models by a drawn layer that shows the same", () => {
    const lod2 = (conf: object, visible = true) => ({
      id: "own-lod2",
      visible,
      conf: { semanticIdentifier: "lod2", ...conf },
    });
    state.baseMarkers = true;
    state.libre3d = true;
    const drawsModels = () => drawnNames().includes("models-a");
    const drawsModelsInShadow = () => drawnNames().includes("models-a-shadow");

    state.layers = [lod2({})];
    expect(drawsModels()).toBe(false);
    expect(drawnNames()).toContain("base:base-a");
    state.shadow = { enabled: true };
    expect(drawsModelsInShadow()).toBe(false);
    state.shadow = undefined;

    // switched off, something else, or only a part of the city
    state.layers = [lod2({}, false)];
    expect(drawsModels()).toBe(true);
    state.layers = [lod2({ semanticIdentifier: "trees" })];
    expect(drawsModels()).toBe(true);
    state.layers = [lod2({ semanticFootprint: "footprint.geojson" })];
    expect(drawsModels()).toBe(true);

    // a background that names nothing keeps its models
    state.selected3d = { background: 1 };
    state.layers = [lod2({})];
    expect(drawnNames()).toContain("models-b");
  });

  it("cuts drawn layers that cover a part of the city out of the background's models", () => {
    const partial = (id: string, visible = true) => ({
      id,
      visible,
      conf: {
        semanticIdentifier: "lod2",
        semanticFootprint: `https://tiles.example/${id}/footprint.geojson`,
      },
    });
    state.libre3d = true;
    const models = () =>
      drawnLayers().find(
        (layer) => layer.type === "vector" && layer.style === "models-a"
      ) as {
        userStyleTransformKey?: string;
        userStyleTransform?: (style: unknown) => {
          layers: { metadata: { carmaConf: { "3d": { cutout?: unknown } } } }[];
        };
      };
    const cutout = () =>
      models().userStyleTransform?.({
        layers: [{ metadata: { carmaConf: { "3d": {} } } }],
      }).layers[0].metadata.carmaConf["3d"].cutout;
    const uncutKey = models().userStyleTransformKey;

    state.layers = [
      partial("b"),
      partial("a"),
      partial("b"),
      partial("c", false),
    ];
    expect(cutout()).toEqual({
      url: [
        "https://tiles.example/a/footprint.geojson",
        "https://tiles.example/b/footprint.geojson",
      ],
      keep: "outside",
    });
    const cutKey = models().userStyleTransformKey;
    expect(cutKey).not.toBe(uncutKey);

    // the order of the stack changes nothing, another area does
    state.layers = [partial("a"), partial("b")];
    expect(models().userStyleTransformKey).toBe(cutKey);
    state.layers = [partial("a")];
    expect(models().userStyleTransformKey).not.toBe(cutKey);
    state.layers = [];
    expect(models().userStyleTransformKey).toBe(uncutKey);
  });

  it("leaves a bridge mask off the map unless the url names its insert", () => {
    state.layers = [bridgeMask];
    expect(drawnIds()).toEqual([]);
    state.search = "?mask=buga-bruecke";
    expect(drawnIds()).toEqual(["buga-bruecke"]);
  });

  it("drops the base map when the drawn user layers are only standalone meshes", () => {
    state.layers = [standaloneMesh, bridgeMask];
    drawnIds();
    expect(lastBackgroundOptions()).toMatchObject({ standaloneMeshOnly: true });
    state.search = "?mask=buga-bruecke";
    drawnIds();
    expect(lastBackgroundOptions()).toMatchObject({
      standaloneMeshOnly: false,
    });
  });

  it("keeps the base map while a conditional mesh is not drawn", () => {
    state.layers = [pmShowMesh];
    expect(drawnIds()).toEqual([]);
    expect(lastBackgroundOptions()).toMatchObject({
      standaloneMeshOnly: false,
    });
    state.pathname = "/pm-show";
    expect(drawnIds()).toEqual(["pm-show-mesh"]);
    expect(lastBackgroundOptions()).toMatchObject({ standaloneMeshOnly: true });
  });
});
