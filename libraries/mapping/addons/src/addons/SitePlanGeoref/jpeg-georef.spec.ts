import { expect, it } from "vitest";
import { georefOf, withGeoref, type PlanGeoref } from "./jpeg-georef";
import { jpegDpi } from "./scan-dpi";

const JFIF = [
  0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 0, 200, 0,
  200, 0, 0,
];
/** "hi", as a scanner might leave it */
const FOREIGN_COMMENT = [0xff, 0xfe, 0, 4, 0x68, 0x69];
/** the picture data holds something that looks like a comment */
const SCAN = [0xff, 0xda, 0, 2, 1, 2, 0xff, 0xfe, 0, 2, 3, 0xff, 0xd9];
const jpeg = Uint8Array.from([...JFIF, ...FOREIGN_COMMENT, ...SCAN]);

const georef: PlanGeoref = {
  placement: {
    center: [370000.123456789, 5676000.5],
    metersPerPixel: 0.0635,
    rotation: -12.3,
  },
  rect: { x: 100, y: 20, width: 120, height: 80 },
  image: { width: 400, height: 200 },
};

const saved = (bytes: Uint8Array<ArrayBuffer>, value: unknown = georef) =>
  Uint8Array.from(
    withGeoref(bytes, value as PlanGeoref).flatMap((piece) => Array.from(piece))
  );

it("reads back what was written, exactly", () => {
  expect(georefOf(jpeg)).toBeUndefined();
  expect(georefOf(saved(jpeg))).toEqual(georef);
});

it("leaves the rest of the file as it was", () => {
  const bytes = saved(jpeg);
  const head = [...JFIF, ...FOREIGN_COMMENT];
  expect(Array.from(bytes.subarray(0, head.length))).toEqual(head);
  expect(Array.from(bytes.subarray(-SCAN.length))).toEqual(SCAN);
  expect(jpegDpi(new DataView(bytes.buffer))).toBe(200);
});

it("replaces what an earlier save has written", () => {
  const moved = {
    ...georef,
    placement: { ...georef.placement, rotation: 5 },
  };
  expect(saved(saved(jpeg), moved)).toEqual(saved(jpeg, moved));
});

it("does not trust what the file says", () => {
  const { placement, rect } = georef;
  for (const change of [
    { crs: "EPSG:3857" },
    { placement: undefined },
    { placement: { ...placement, center: [370000, null] } },
    { placement: { ...placement, metersPerPixel: 0 } },
    { placement: { ...placement, rotation: "5" } },
    { rect: { ...rect, x: 300 } },
    { image: { width: 0, height: 0 } },
  ]) {
    expect(georefOf(saved(jpeg, { ...georef, ...change }))).toBeUndefined();
  }
});

it("copes with other and broken files", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
  expect(georefOf(png)).toBeUndefined();
  expect(georefOf(new Uint8Array(0))).toBeUndefined();
  expect(georefOf(saved(jpeg).subarray(0, 60))).toBeUndefined();
  expect(() => withGeoref(png, georef)).toThrow();
});
