import type {
  LayerSpecification,
  Map as MaplibreMap,
  MapGeoJSONFeature,
} from "maplibre-gl";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { pickGlass } from "./glassPicking";
import {
  POLYGON_SELECTION,
  polygonTargets,
  selectionLayers,
} from "./polygonSelection";

const area = { source: "planning", sourceLayer: "areas", id: 0 };
const layers: LayerSpecification[] = [
  {
    id: "areas",
    type: "fill",
    source: area.source,
    "source-layer": area.sourceLayer,
  },
];

describe("polygon selection", () => {
  it("keeps the thematic fill and outlines feature zero in blue", () => {
    expect(selectionLayers(layers, [area])).toMatchObject([
      {
        type: "line",
        filter: ["==", ["id"], 0],
        paint: { "line-color": "#3A7CEB" },
      },
    ]);
    expect(POLYGON_SELECTION.glass).toBe("outline");
    expect(POLYGON_SELECTION.roofOnly).toBe(true);
  });

  it("clears the outline and ignores unrelated features with the same id", () => {
    expect(selectionLayers(layers, [])).toEqual([]);
    expect(
      selectionLayers(layers, [
        { ...area, sourceLayer: "labels" },
        { ...area, source: "other" },
      ])
    ).toEqual([]);
  });

  it("includes the polygon selected via its label", () => {
    const label = { ...area, sourceLayer: "labels" };
    const map = {
      getStyle: () => ({ layers }),
      getSource: () => ({}),
      getFeatureState: (target: typeof area) => ({
        selected: target.sourceLayer === "areas",
      }),
    } as unknown as MaplibreMap;
    expect(polygonTargets(map, label)).toEqual([label, area]);
    expect(polygonTargets(map, null)).toEqual([]);
  });

  it("keeps glow and tint available as alternatives", () => {
    expect(selectionLayers(layers, [area], "glow")).toHaveLength(3);
    expect(
      selectionLayers(layers, [area], "tint-outline").map((l) => l.type)
    ).toEqual(["fill", "line"]);
  });
});

describe("glass picking", () => {
  // Two features share one draw call, twelve triangles per box.
  const box = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();
  const geometry = new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        ...box.attributes.position.array,
        ...box.clone().translate(3, 0, 0).attributes.position.array,
      ],
      3
    )
  );
  // Mark both horizontal faces so that the test box behaves like an
  // open-bottomed glass body when its lid is hidden.
  const tops = Array.from(box.attributes.normal.array)
    .filter((_, i) => i % 3 === 1)
    .map(Math.abs);
  geometry.setAttribute(
    "aTop",
    new THREE.Float32BufferAttribute([...tops, ...tops], 1)
  );
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  );
  const batches = new Map([
    [
      mesh,
      [0, 1].map((id) => ({
        feature: { ...area, id } as MapGeoJSONFeature,
        endFace: 12 * (id + 1),
        outline: [],
      })),
    ],
  ]);
  const click = (x: number, y: number, z: number, lidVisible = true) => {
    const camera = new THREE.PerspectiveCamera(60, 4 / 3);
    camera.position.set(x, y, z);
    camera.lookAt(x, 0, 0);
    camera.updateMatrixWorld();
    return pickGlass(
      batches,
      camera,
      { x: 400, y: 300 },
      { clientWidth: 800, clientHeight: 600 },
      lidVisible
    );
  };
  it("hits a wall without needing a ground intersection", () => {
    expect(click(0, 0, 6)?.id).toBe(0);
  });
  it("resolves the roof of a second feature in the same mesh", () => {
    expect(click(3, 6, 0)?.id).toBe(1);
  });
  it("ignores an invisible lid while keeping the walls selectable", () => {
    expect(click(3, 6, 0, false)).toBeUndefined();
    expect(click(3, 0, 6, false)?.id).toBe(1);
  });
  it("passes through the gap between the bodies", () => {
    expect(click(1.5, 0, 6)).toBeUndefined();
  });
});
