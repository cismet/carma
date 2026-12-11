import { MercatorCoordinate } from "maplibre-gl";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Carma3dConfig, MappedFeature } from "../types";
import { CROWN_UNDERSIDE_SHADE, hasRecolorableCrowns, recolorCrowns } from "./crownColors";
import type { CrownDetailView } from "./crownDetail";
import { buildLatheInstances } from "./LatheFactory";
import { buildLoftMeshes, updateLoftCrownDetail } from "./LoftFactory";

const config: Carma3dConfig = {
  sourceId: "trees",
  sourceLayer: "trees",
  defaultType: "CONICAL",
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

const feature = (
  sourceIndex: number,
  lng: number,
  color: string | null
): MappedFeature => ({
  type: "CONICAL",
  lng,
  lat: 51.2,
  elevation: 0,
  heightVar: 1,
  diameterVar: 1,
  rotation: 0.4,
  color,
  ring: null,
  heightMax: 10,
  radiusMax: 3,
  _sourceIndex: sourceIndex,
});

const origin = MercatorCoordinate.fromLngLat([7.2, 51.2], 0);

const build = (
  factory: typeof buildLatheInstances,
  features: MappedFeature[]
): THREE.Scene => {
  const scene = new THREE.Scene();
  factory(
    features,
    scene,
    origin,
    origin.meterInMercatorCoordinateUnits(),
    config
  );
  return scene;
};

const shaded = (hex: string, lightness: number): THREE.Color =>
  new THREE.Color(hex).offsetHSL(0, 0, lightness);

const expectColor = (actual: THREE.Color, expected: THREE.Color) => {
  expect(actual.r).toBeCloseTo(expected.r, 5);
  expect(actual.g).toBeCloseTo(expected.g, 5);
  expect(actual.b).toBeCloseTo(expected.b, 5);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("recolorCrowns on instanced crowns", () => {
  const crownMesh = (scene: THREE.Scene): THREE.InstancedMesh =>
    scene.getObjectByName("crown-CONICAL") as THREE.InstancedMesh;

  it("repaints each crown from its feature's new colour and keeps its shade", () => {
    // 0.75 draws a lightness offset of +0.015 for every crown
    vi.spyOn(Math, "random").mockReturnValue(0.75);
    const scene = build(buildLatheInstances, [
      feature(4, 7.2, "#ff0000"),
      feature(9, 7.2001, "#0000ff"),
    ]);
    const crowns = crownMesh(scene);
    const before = new THREE.Color();
    crowns.getColorAt(0, before);
    expectColor(before, shaded("#ff0000", 0.015));

    const next: Record<number, string> = { 4: "#00ff00", 9: "#ffff00" };
    const repainted = recolorCrowns(scene, (index) => next[index] ?? null);

    expect(repainted).toBe(2);
    const after = new THREE.Color();
    crowns.getColorAt(0, after);
    expectColor(after, shaded("#00ff00", 0.015));
    crowns.getColorAt(1, after);
    expectColor(after, shaded("#ffff00", 0.015));
  });

  it("falls back to the type's default colour where the feature has none", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const scene = build(buildLatheInstances, [feature(0, 7.2, "#ff0000")]);

    recolorCrowns(scene, () => null);

    const after = new THREE.Color();
    crownMesh(scene).getColorAt(0, after);
    expectColor(after, new THREE.Color("#1f5f1f"));
  });

  it("leaves position, size and rotation as they were", () => {
    const scene = build(buildLatheInstances, [feature(0, 7.2, "#ff0000")]);
    const crowns = crownMesh(scene);
    const before = new THREE.Matrix4();
    crowns.getMatrixAt(0, before);

    recolorCrowns(scene, () => "#00ff00");

    const after = new THREE.Matrix4();
    crowns.getMatrixAt(0, after);
    expect(after.equals(before)).toBe(true);
  });
});

describe("recolorCrowns on merged crowns", () => {
  // 50 m south of both crowns (scene-local z points south), level with their
  // middle and looking north: each is about 60 px wide, so both are merged.
  const nearView = (): CrownDetailView => {
    const camera = new THREE.PerspectiveCamera(90, 1, 1, 100_000);
    camera.position.set(3.5, 6.5, 50);
    camera.lookAt(3.5, 6.5, 0);
    camera.updateMatrixWorld();
    return {
      projection: camera.projectionMatrix
        .clone()
        .multiply(camera.matrixWorldInverse),
      width: 1000,
      height: 1000,
    };
  };

  it("repaints a crown's vertices, its underside darker, and what a highlight restores", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const scene = build(buildLoftMeshes, [
      feature(2, 7.2, "#ff0000"),
      feature(5, 7.2001, "#0000ff"),
    ]);
    updateLoftCrownDetail(scene, nearView());
    const crowns = scene.getObjectByName("loft-crowns") as THREE.Mesh;
    const colors = crowns.geometry.getAttribute("color") as THREE.BufferAttribute;
    const ranges = crowns.userData["vertexRanges"] as Array<{
      vertexStart: number;
      vertexEnd: number;
    }>;

    recolorCrowns(scene, (index) => (index === 5 ? "#00ff00" : null));

    const side = new THREE.Color().fromBufferAttribute(colors, ranges[1].vertexStart);
    expectColor(side, new THREE.Color("#00ff00"));
    const underside = new THREE.Color().fromBufferAttribute(
      colors,
      ranges[1].vertexEnd - 1
    );
    expectColor(
      underside,
      new THREE.Color("#00ff00").multiplyScalar(CROWN_UNDERSIDE_SHADE)
    );
    const fallback = new THREE.Color().fromBufferAttribute(colors, ranges[0].vertexStart);
    expectColor(fallback, new THREE.Color("#1f5f1f"));
    expect(Array.from(crowns.userData["originalColors"] as Float32Array)).toEqual(
      Array.from(colors.array)
    );
  });
});

describe("hasRecolorableCrowns", () => {
  it("is false for a scene without crowns", () => {
    expect(hasRecolorableCrowns(new THREE.Scene())).toBe(false);
  });

  it("is true once a factory built crowns", () => {
    const scene = build(buildLatheInstances, [feature(0, 7.2, null)]);
    expect(hasRecolorableCrowns(scene)).toBe(true);
  });
});
