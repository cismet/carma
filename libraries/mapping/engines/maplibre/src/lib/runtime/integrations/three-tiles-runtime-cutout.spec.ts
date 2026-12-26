// @vitest-environment jsdom

import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildThreeTilesRuntime } from "./three-tiles-runtime";
import {
  createCutoutDepthMaterial,
  createCutoutUniforms,
  createThreeTilesCutout,
} from "./three-tiles-runtime-cutout";

vi.hoisted(() => {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: () => "blob:vitest-maplibre-worker",
  });
});

const LON = 7.2;
const LAT = 51.26;

/** A square of `size` degrees whose south-west corner is offset by `at`. */
const square = (at: number, size = 0.002) => ({
  type: "Polygon",
  coordinates: [
    [
      [LON + at, LAT + at],
      [LON + at + size, LAT + at],
      [LON + at + size, LAT + at + size],
      [LON + at, LAT + at + size],
      [LON + at, LAT + at],
    ],
  ],
});

const ecef = (lon: number, lat: number) => {
  const a = 6378137;
  const e2 = 6.69437999014e-3;
  const [l, p] = [lon, lat].map(THREE.MathUtils.degToRad);
  const n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  return new THREE.Vector3(
    n * Math.cos(p) * Math.cos(l),
    n * Math.cos(p) * Math.sin(l),
    n * (1 - e2) * Math.sin(p)
  );
};

/**
 * jsdom has no canvas. This one keeps the calls the mask makes and fills each
 * path of axis-parallel rectangles by the even-odd rule.
 */
const fakeCanvas = () => {
  let pixels = new Uint8ClampedArray();
  let rectangles: number[][][] = [];
  const canvas = { width: 0, height: 0 };
  const level = () => (context.fillStyle === "#fff" ? 255 : 0);
  const context = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    lineJoin: "",
    fillRect: () => {
      pixels = new Uint8ClampedArray(canvas.width * canvas.height * 4);
      pixels.fill(level());
    },
    beginPath: () => {
      rectangles = [];
    },
    moveTo: (x: number, y: number) => rectangles.push([[x, y]]),
    lineTo: (x: number, y: number) => rectangles.at(-1)!.push([x, y]),
    closePath: () => {},
    stroke: () => {},
    fill: () => {
      const boxes = rectangles.map((points) => {
        const xs = points.map(([x]) => x);
        const ys = points.map(([, y]) => y);
        return [
          Math.min(...xs),
          Math.min(...ys),
          Math.max(...xs),
          Math.max(...ys),
        ];
      });
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++) {
          const hits = boxes.filter(
            ([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1
          ).length;
          if (hits % 2 === 1) pixels[(y * canvas.width + x) * 4] = level();
        }
    },
    getImageData: () => ({ data: pixels }),
  };
  return Object.assign(canvas, { getContext: () => context });
};

const files: Record<string, unknown> = {};
let fileNumber = 0;
/** A url of its own per test, the module keeps polygons per url. */
const publish = (geojson: unknown): string => {
  const url = `https://tiles.example/${fileNumber++}/footprint.geojson`;
  files[url] = geojson;
  return url;
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      files[url]
        ? { ok: true, json: async () => files[url] }
        : { ok: false, status: 404 }
    )
  );
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((name: string) =>
    name === "canvas" ? fakeCanvas() : createElement(name)) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const setUp = () => {
  const onMaskChanged = vi.fn();
  const uniforms = createCutoutUniforms();
  const cutout = createThreeTilesCutout({
    uniforms,
    getEcefFrame: () => new THREE.Group(),
    requestRepaint: () => {},
    onMaskChanged,
  });
  const isCutAt = (at: number) => cutout.isCutAway(ecef(LON + at, LAT + at));
  return { cutout, uniforms, onMaskChanged, isCutAt };
};

describe("tileset cutout", () => {
  it("treats several polygon files as one area, their overlap included", async () => {
    const { cutout, isCutAt } = setUp();
    cutout.setCutout({
      url: [publish(square(0)), publish(square(0.001))],
      keep: "outside",
    });
    await vi.waitFor(() => expect(cutout.isActive()).toBe(true));
    expect(isCutAt(0.0005)).toBe(true); // first only
    expect(isCutAt(0.0015)).toBe(true); // both
    expect(isCutAt(0.0025)).toBe(true); // second only
    expect(isCutAt(0.0035)).toBe(false);
    expect(isCutAt(-0.0005)).toBe(false);
  });

  it("cuts what it has when one of the files does not load", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { cutout, isCutAt } = setUp();
    cutout.setCutout({
      url: [publish(square(0)), "https://tiles.example/none.geojson"],
      keep: "outside",
    });
    await vi.waitFor(() => expect(cutout.isActive()).toBe(true));
    expect(isCutAt(0.0005)).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("leaves the tileset whole when no file loads", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { cutout, onMaskChanged, isCutAt } = setUp();
    cutout.setCutout({
      url: "https://tiles.example/none-either.geojson",
      keep: "outside",
    });
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    await Promise.resolve();
    expect(cutout.isActive()).toBe(false);
    expect(isCutAt(0.0005)).toBe(false);
    expect(onMaskChanged).not.toHaveBeenCalled();
  });

  it("tells when a mask takes effect and when it is dropped, once each", async () => {
    const { cutout, onMaskChanged } = setUp();
    const url = publish(square(0));
    cutout.setCutout({ url, keep: "outside" });
    expect(onMaskChanged).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onMaskChanged).toHaveBeenCalledTimes(1));
    cutout.setCutout({ url: [url], keep: "outside" });
    expect(onMaskChanged).toHaveBeenCalledTimes(1);
    cutout.setCutout(undefined);
    expect(onMaskChanged).toHaveBeenCalledTimes(2);
    expect(cutout.isActive()).toBe(false);
  });
});

describe("shadow of a cut tileset", () => {
  it("cuts the depth material with the shader code three ships", () => {
    const material = createCutoutDepthMaterial(createCutoutUniforms());
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: THREE.ShaderLib.depth.vertexShader,
      fragmentShader: THREE.ShaderLib.depth.fragmentShader,
    };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain("vProjWorld = (modelMatrix");
    expect(shader.fragmentShader).toContain("varying vec3 vProjWorld;");
    expect(shader.fragmentShader).toContain("cutoutKept < 0.5) discard");
    expect(Object.keys(shader.uniforms)).toEqual([
      "uCutoutMode",
      "uCutoutMatrix",
      "tCutout",
    ]);
  });

  it("gives the meshes the cut shadow while a mask is in force", async () => {
    const onContentChanged = vi.fn();
    const runtime = buildThreeTilesRuntime(
      "models",
      "tileset.json",
      [LON, LAT],
      {
        onContentChanged,
      }
    );
    const box = (material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
      runtime.scene.root.add(mesh);
      return mesh;
    };
    const house = box(new THREE.MeshStandardMaterial());
    const foliage = box(new THREE.MeshStandardMaterial({ alphaTest: 0.5 }));

    runtime.appearance.setCutout({ url: publish(square(0)), keep: "outside" });
    expect(house.customDepthMaterial).toBeUndefined();
    await vi.waitFor(() => expect(onContentChanged).toHaveBeenCalledTimes(1));
    expect(house.customDepthMaterial?.name).toBe("tileset-cutout-shadow");
    expect(foliage.customDepthMaterial).toBeUndefined();

    runtime.appearance.setCutout(null);
    expect(house.customDepthMaterial).toBeUndefined();
    expect(onContentChanged).toHaveBeenCalledTimes(2);
  });
});
