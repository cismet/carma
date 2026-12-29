import { expect, it } from "vitest";
import type { Geometry } from "geojson";
import { nearestCorner } from "./alkis-snap";

const square = (x: number, y: number, side: number) => [
  [x, y],
  [x + side, y],
  [x + side, y + side],
  [x, y + side],
  [x, y],
];
const parcel: Geometry = { type: "Polygon", coordinates: [square(0, 0, 100)] };
const buildings: Geometry = {
  type: "MultiPolygon",
  coordinates: [[square(10, 10, 20), square(15, 15, 5)], [square(60, 60, 20)]],
};
const asIs = ([x, y]: [number, number]) => ({ x, y });
const nearest = (x: number, y: number, geometries = [parcel, buildings]) =>
  nearestCorner(geometries, { x, y }, asIs, 12);

it("takes the nearest corner of all shapes, holes included", () => {
  expect(nearest(3, 2)).toEqual([0, 0]);
  expect(nearest(8, 9)).toEqual([10, 10]);
  expect(nearest(16, 16)).toEqual([15, 15]);
  expect(nearest(79, 82)).toEqual([80, 80]);
});

it("finds none out of reach, not even on an edge", () => {
  expect(nearest(50, 0)).toBeNull();
  expect(nearest(3, 2, [])).toBeNull();
});

it("measures on the screen", () => {
  const zoomedIn = ([x, y]: [number, number]) => ({ x: x * 10, y: y * 10 });
  expect(nearestCorner([parcel], { x: 30, y: 0 }, zoomedIn, 12)).toBeNull();
  expect(nearestCorner([parcel], { x: 990, y: 5 }, zoomedIn, 12)).toEqual([
    100, 0,
  ]);
});

it("takes the first shape's corner when two are equally close", () => {
  expect(nearest(5, 5)).toEqual([0, 0]);
  expect(nearest(5, 5, [buildings, parcel])).toEqual([10, 10]);
});
