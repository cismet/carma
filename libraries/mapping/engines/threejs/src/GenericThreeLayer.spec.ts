import type {
  CustomRenderMethodInput,
  Map as MaplibreMap,
} from "maplibre-gl";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildLatheInstances } from "./factories/LatheFactory";
import { buildLoftMeshes } from "./factories/LoftFactory";
import {
  buildGenericLayer,
  type RebuildFn,
  recolorGenericLayer,
  updateGenericLayerDetail,
} from "./GenericThreeLayer";
import type { Carma3dConfig, MappedFeature } from "./types";

const config: Carma3dConfig = {
  sourceId: "trees",
  sourceLayer: "trees",
  mapCenter: [7.2, 51.2],
  defaultType: "CONICAL",
  fields: { colorField: "ndvi_2023" },
  trunkColors: ["#5c3a1e"],
  typeMap: {
    CONICAL: {
      profileName: "conical",
      defaultColor: "#1f5f1f",
      baseDims: { height: 10, radius: 3 },
      trunkFrac: 0.3,
    },
  },
};

const sourceFeature = (id: string, ndvi2023: string, ndvi2024: string) => ({
  id,
  properties: { ndvi_2023: ndvi2023, ndvi_2024: ndvi2024 },
  source: "trees",
  sourceLayer: "trees",
  geometry: null,
});

const mapped = (
  sourceIndex: number,
  lng: number,
  color: string,
  lat = 51.2
): MappedFeature => ({
  type: "CONICAL",
  lng,
  lat,
  elevation: 0,
  heightVar: 1,
  diameterVar: 1,
  rotation: 0,
  color,
  ring: null,
  heightMax: 10,
  radiusMax: 3,
  _sourceIndex: sourceIndex,
});

const buildTwoTrees = () => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  const layer = buildGenericLayer(config, buildLatheInstances, "trees-3d");
  layer.scene = new THREE.Scene();
  layer.map = { triggerRepaint: vi.fn() } as unknown as MaplibreMap;
  layer._sourceFeatures = [
    sourceFeature("a", "#ff0000", "#00ff00"),
    sourceFeature("b", "#0000ff", "#ffff00"),
  ];
  layer._features = [mapped(0, 7.2, "#ff0000"), mapped(1, 7.2001, "#0000ff")];
  layer._lastColorField = "ndvi_2023";
  layer.rebuild();
  const crowns = layer.scene.getObjectByName(
    "crown-CONICAL"
  ) as THREE.InstancedMesh;
  return { layer, crowns };
};

const colorAt = (mesh: THREE.InstancedMesh, index: number): string => {
  const color = new THREE.Color();
  mesh.getColorAt(index, color);
  return `#${color.getHexString()}`;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recolorGenericLayer", () => {
  it("repaints the crowns from the new colour field without building them again", () => {
    const { layer, crowns } = buildTwoTrees();
    layer._config = { ...config, fields: { colorField: "ndvi_2024" } };

    expect(recolorGenericLayer(layer)).toBe(true);

    expect(layer.scene.children).toContain(crowns);
    expect(colorAt(crowns, 0)).toBe("#00ff00");
    expect(colorAt(crowns, 1)).toBe("#ffff00");
    expect(layer._lastColorField).toBe("ndvi_2024");
    expect(layer._features.map((feature) => feature.color)).toEqual([
      "#00ff00",
      "#ffff00",
    ]);
  });

  it("keeps a selected crown highlighted and gives it its new colour once deselected", () => {
    const { layer, crowns } = buildTwoTrees();
    layer.highlight(1);
    const highlight = colorAt(crowns, 1);
    layer._config = { ...config, fields: { colorField: "ndvi_2024" } };

    recolorGenericLayer(layer);

    expect(colorAt(crowns, 1)).toBe(highlight);
    expect(layer._highlightedFeatureId).toBe("b");
    layer.unhighlight();
    expect(colorAt(crowns, 1)).toBe("#ffff00");
  });

  it("reports false while there are no crowns to repaint", () => {
    const layer = buildGenericLayer(config, buildLatheInstances, "trees-3d");
    layer.scene = new THREE.Scene();

    expect(recolorGenericLayer(layer)).toBe(false);
  });
});

describe("updateGenericLayerDetail", () => {
  const SIZE = 1000;
  const METRES_PER_DEGREE = 111_200;

  // Tree a about 20 m east and 50 m north of the origin, tree b 1 km north.
  // Seen from the origin, 6.5 m up (crown middle), looking north with a 90°
  // view, a is drawn full and b coarse, about 3 px wide.
  const buildRenderedLayer = (factory: RebuildFn = buildLatheInstances) => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const layer = buildGenericLayer(config, factory, "trees-3d");
    layer.scene = new THREE.Scene();
    const canvas = {
      clientWidth: SIZE,
      clientHeight: SIZE,
      getBoundingClientRect: () => ({ width: SIZE, height: SIZE }),
    };
    layer.map = {
      triggerRepaint: vi.fn(),
      getCanvas: () => canvas,
    } as unknown as MaplibreMap;
    layer._sourceFeatures = [
      sourceFeature("a", "#ff0000", "#00ff00"),
      sourceFeature("b", "#0000ff", "#ffff00"),
    ];
    layer._features = [
      mapped(0, 7.2003, "#ff0000", 51.2 + 50 / METRES_PER_DEGREE),
      mapped(1, 7.2, "#0000ff", 51.2 + 1_000 / METRES_PER_DEGREE),
    ];
    layer._lastColorField = "ndvi_2023";
    layer.rebuild();

    const eye = new THREE.PerspectiveCamera(90, 1, 1, 100_000);
    eye.position.set(0, 6.5, 0);
    eye.lookAt(0, 6.5, -1);
    eye.updateMatrixWorld();
    layer.camera = new THREE.Camera();
    layer.camera.projectionMatrix
      .copy(eye.projectionMatrix)
      .multiply(eye.matrixWorldInverse);
    layer.camera.projectionMatrixInverse
      .copy(layer.camera.projectionMatrix)
      .invert();
    layer._hasRendered = true;
    return layer;
  };

  const meshNamed = (layer: ReturnType<typeof buildRenderedLayer>, name: string) =>
    layer.scene.getObjectByName(name) as THREE.InstancedMesh;

  it("keeps a selected crown highlighted when the split draws it coarse", () => {
    const layer = buildRenderedLayer();
    layer.highlight(1);

    expect(updateGenericLayerDetail(layer)).toBe(true);

    const full = meshNamed(layer, "crown-CONICAL");
    const coarse = meshNamed(layer, "crown-coarse-CONICAL");
    expect(coarse.userData["sourceIndices"]).toEqual([1]);
    expect(colorAt(coarse, 0)).toBe("#3a7ceb");
    expect(colorAt(full, 0)).toBe("#ff0000");
    expect(layer._highlightedFeatureId).toBe("b");
    layer.unhighlight();
    expect(colorAt(coarse, 0)).toBe("#0000ff");
  });

  it("reports what the crowns draw after the split", () => {
    const layer = buildRenderedLayer();
    const built = layer._stats;

    updateGenericLayerDetail(layer);

    expect(layer._stats.treeCount).toBe(2);
    expect(layer._stats.drawCalls).toBe(4);
    expect(layer._stats.triangles).toBeLessThan(built.triangles);
  });

  it("picks a far crown drawn coarse", () => {
    const layer = buildRenderedLayer();
    updateGenericLayerDetail(layer);

    // one pixel below the middle: a ray that drops 2 m over 1 km
    const hit = layer.raycast(SIZE / 2, SIZE / 2 + 1);

    expect(hit?.resolvedSourceIndex).toBe(1);
  });

  it("does nothing before the layer has rendered", () => {
    const layer = buildRenderedLayer();
    layer._hasRendered = false;

    expect(updateGenericLayerDetail(layer)).toBe(false);
    expect(meshNamed(layer, "crown-CONICAL").count).toBe(2);
  });

  describe("with loft crowns", () => {
    const mergedColor = (
      layer: ReturnType<typeof buildRenderedLayer>,
      sourceIndex: number
    ): string => {
      const mesh = layer.scene.getObjectByName("loft-crowns") as THREE.Mesh;
      const range = (
        mesh.userData["vertexRanges"] as Array<{
          vertexStart: number;
          sourceIndex: number;
        }>
      ).find((r) => r.sourceIndex === sourceIndex)!;
      const color = new THREE.Color().fromBufferAttribute(
        mesh.geometry.getAttribute("color") as THREE.BufferAttribute,
        range.vertexStart
      );
      return `#${color.getHexString()}`;
    };

    const merged = (layer: ReturnType<typeof buildRenderedLayer>): number[] => {
      const mesh = layer.scene.getObjectByName("loft-crowns") as
        | THREE.Mesh
        | undefined;
      if (!mesh) return [];
      return (
        mesh.userData["faceRanges"] as Array<{ sourceIndex: number }>
      ).map((r) => r.sourceIndex);
    };

    it("keeps a selected crown highlighted when the split merges it", () => {
      const layer = buildRenderedLayer(buildLoftMeshes);
      layer.highlight(0);
      expect(colorAt(meshNamed(layer, "crown-coarse-CONICAL"), 0)).toBe(
        "#3a7ceb"
      );

      expect(updateGenericLayerDetail(layer)).toBe(true);

      expect(merged(layer)).toEqual([0]);
      expect(mergedColor(layer, 0)).toBe("#3a7ceb");
      expect(colorAt(meshNamed(layer, "crown-coarse-CONICAL"), 0)).toBe(
        "#0000ff"
      );
      expect(layer._highlightedFeatureId).toBe("a");
      layer.unhighlight();
      expect(mergedColor(layer, 0)).toBe("#ff0000");
    });

    it("picks a far crown drawn coarse", () => {
      const layer = buildRenderedLayer(buildLoftMeshes);
      updateGenericLayerDetail(layer);

      const hit = layer.raycast(SIZE / 2, SIZE / 2 + 1);

      expect(hit?.resolvedSourceIndex).toBe(1);
    });

    it("picks a near crown merged with its outline", () => {
      const layer = buildRenderedLayer(buildLoftMeshes);
      updateGenericLayerDetail(layer);
      const centre = new THREE.Vector3();
      const crowns = layer.scene.getObjectByName("loft-crowns") as THREE.Mesh;
      crowns.geometry.computeBoundingBox();
      crowns.geometry.boundingBox!.getCenter(centre).project(layer.camera);

      // a few pixels below the middle: a level ray finds no candidates
      const hit = layer.raycast(
        ((centre.x + 1) / 2) * SIZE,
        ((1 - centre.y) / 2) * SIZE + 5
      );

      expect(hit?.resolvedSourceIndex).toBe(0);
    });

    it("splits on the first frame when the build came before it", () => {
      const layer = buildRenderedLayer(buildLoftMeshes);
      const view = layer.camera.projectionMatrix.clone();
      layer._hasRendered = false;

      expect(updateGenericLayerDetail(layer)).toBe(false);
      expect(layer._detailPending).toBe(true);
      expect(merged(layer)).toEqual([]);

      // The map's matrix that, with the layer's own placement, gives `view`.
      const origin = layer._originMerc!;
      const placement = new THREE.Matrix4()
        .makeTranslation(origin.x, origin.y, origin.z)
        .scale(new THREE.Vector3(layer._mScale, -layer._mScale, layer._mScale))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      const mainMatrix = view.multiply(placement.invert()).elements;
      const gl = {
        DEPTH_RANGE: 0x0b70,
        getParameter: () => new Float32Array([0, 1]),
        depthRange: vi.fn(),
      } as unknown as WebGL2RenderingContext;
      // the host draws, so no WebGL renderer is needed here
      layer._sceneHost = { takesOver: () => true, dispose: vi.fn() };

      layer.render(gl, {
        defaultProjectionData: { mainMatrix },
      } as unknown as CustomRenderMethodInput);

      expect(layer._detailPending).toBe(false);
      expect(merged(layer)).toEqual([0]);
      expect(meshNamed(layer, "crown-coarse-CONICAL").userData["sourceIndices"]).toEqual([1]);
    });
  });
});
