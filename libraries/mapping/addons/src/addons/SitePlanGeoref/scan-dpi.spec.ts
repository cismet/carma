import { expect, it } from "vitest";
import { jpegDpi, scanDpi } from "./scan-dpi";

const jfif = (unit: number, density: number) =>
  new DataView(
    Uint8Array.from([
      0xff,
      0xd8,
      0xff,
      0xe0,
      0,
      16,
      0x4a,
      0x46,
      0x49,
      0x46,
      0,
      1,
      1,
      unit,
      density >> 8,
      density & 255,
      0,
      0,
    ]).buffer
  );

it("reads dots per inch and per centimetre", () => {
  expect(jpegDpi(jfif(1, 200))).toBe(200);
  expect(jpegDpi(jfif(2, 100))).toBeCloseTo(254);
  expect(scanDpi(300, 2)).toBe(300);
});

it("does not trust a missing unit or a default", () => {
  expect(jpegDpi(jfif(0, 200))).toBeUndefined();
  expect(jpegDpi(jfif(1, 72))).toBeUndefined();
  expect(scanDpi(NaN, 2)).toBeUndefined();
});

it("ignores other files", () => {
  expect(jpegDpi(new DataView(new ArrayBuffer(4)))).toBeUndefined();
  expect(jpegDpi(new DataView(new ArrayBuffer(32)))).toBeUndefined();
});
