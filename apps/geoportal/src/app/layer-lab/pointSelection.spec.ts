import type { MapGeoJSONFeature } from "maplibre-gl";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createPinOutline, markSelectedPins } from "./pointSelection";

describe("raised pin selection", () => {
  const match = { source: "poi", sourceLayer: "kita", id: 0 };
  const features = [
    { ...match, source: "other" },
    match,
    { ...match, sourceLayer: "school" },
    { ...match, id: 1 },
  ] as MapGeoJSONFeature[];
  const build = () => {
    const geometry = new THREE.BufferGeometry();
    const flags = new Uint8Array(features.length * 4);
    geometry.setAttribute("aSelected", new THREE.BufferAttribute(flags, 1));
    const heads = features.map(() => new THREE.Group());
    const targets = {
      solids: new Map(heads.map((head, i) => [head, features[i]])),
      billboards: new Map([[geometry, features]]),
    };
    return { flags, heads, targets };
  };

  it("matches the source, source layer and id, including zero, after a rebuild", () => {
    const selection = [match];
    for (const { flags, heads, targets } of [build(), build()]) {
      expect(markSelectedPins(targets, selection)).toEqual([heads[1]]);
      expect([...flags]).toEqual([
        0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0,
      ]);
    }
  });

  it("depth-tests the border and saves its depth only after restoring the face", () => {
    const head = new THREE.Group();
    head.add(new THREE.Mesh(new THREE.BoxGeometry()));
    const outline = createPinOutline([head], new THREE.Vector3(0, 0, 1));
    const draws: string[] = [];
    const renderer = {
      render(object: THREE.Object3D) {
        if (object === head) {
          draws.push("face");
          return;
        }
        const { material } = object.children[0] as THREE.Mesh<
          THREE.BufferGeometry,
          THREE.ShaderMaterial
        >;
        expect(material.depthTest).toBe(true);
        expect(material.depthFunc).toBe(THREE.LessEqualDepth);
        if (material.colorWrite) draws.push("border");
        if (material.depthWrite) draws.push("depth");
      },
    } as THREE.WebGLRenderer;
    outline?.render(renderer, new THREE.Camera(), new THREE.Vector2(320, 200));
    expect(draws).toEqual(["border", "border", "face", "depth"]);
    outline?.dispose();
  });

  it("moves and clears the highlight across quads sharing a texture", () => {
    const { flags, heads, targets } = build();
    markSelectedPins(targets, [match]);
    expect(markSelectedPins(targets, [features[3]])).toEqual([heads[3]]);
    expect([...flags]).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1,
    ]);
    expect(markSelectedPins(targets, [])).toEqual([]);
    expect(flags.some(Boolean)).toBe(false);
  });
});
