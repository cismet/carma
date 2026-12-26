import type { MapGeoJSONFeature } from "maplibre-gl";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { pickPin, type PinTargets } from "./pointPicking";

const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
const canvas = { clientWidth: 200, clientHeight: 200 };
const world = new THREE.Matrix4();
const middle = { x: 100, y: 100 };
const a = { id: 0 } as MapGeoJSONFeature;
const b = { id: 1 } as MapGeoJSONFeature;

const head = (z: number) => {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  group.position.z = z;
  group.updateMatrixWorld();
  return group;
};

const targets = (): PinTargets => ({
  solids: new Map([
    [head(-10), a],
    [head(-5), b],
  ]),
  billboards: new Map(),
});

describe("raised pin picking", () => {
  it("returns the front nested head even when the back one was added first", () => {
    expect(pickPin(targets(), camera, world, 10, middle, canvas)?.feature).toBe(
      b
    );
  });
  it("allows normal map clicks outside the heads and after removal", () => {
    const pins = targets();
    expect(
      pickPin(pins, camera, world, 10, { x: 115, y: 100 }, canvas)
    ).toBeUndefined();
    pins.solids.clear();
    expect(pickPin(pins, camera, world, 10, middle, canvas)).toBeUndefined();
  });
  it("ignores a hidden pin only where a visible surface is closer", () => {
    const root = head(-3);
    const pick = () =>
      pickPin(targets(), camera, world, 10, middle, canvas, () => [{ root }]);
    expect(pick()).toBeUndefined();
    root.visible = false;
    expect(pick()?.feature).toBe(b);
    root.visible = true;
    root.position.z = -7;
    root.updateMatrixWorld();
    expect(pick()?.feature).toBe(b);
  });
  it("follows lifted billboard anchors, CSS offsets and tilt scaling across a batch", () => {
    const pins = targets();
    pins.solids.clear();
    const geometry = new THREE.BufferGeometry();
    const anchors = new THREE.Float32BufferAttribute(
      new Float32Array(8 * 3),
      3
    );
    anchors.setXYZ(0, 0, 0, 5); // behind camera
    anchors.setXYZ(4, 0, 0, -5);
    const size = new THREE.Float32BufferAttribute(new Float32Array(8 * 2), 2);
    size.setXY(0, 30, 30);
    size.setXY(4, 20, 10);
    const offset = new THREE.Float32BufferAttribute(new Float32Array(8 * 2), 2);
    offset.setXY(4, 20, 10);
    geometry
      .setAttribute("position", anchors)
      .setAttribute("aSize", size)
      .setAttribute("aOffset", offset);
    pins.billboards.set(geometry, [a, b]);
    const pick = (x: number, y: number) =>
      pickPin(pins, camera, world, 10, { x, y }, canvas)?.feature;
    expect(pick(100, 100)).toBeUndefined();
    expect(pick(144, 85)).toBe(b);
    expect(pick(146, 85)).toBeUndefined();
    anchors.setY(4, 1);
    expect(pick(130, 85)).toBeUndefined();
    expect(pick(130, 65)).toBe(b);
  });
});
