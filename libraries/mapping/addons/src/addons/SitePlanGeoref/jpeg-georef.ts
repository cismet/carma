import type { CropRect, Size } from "./crop-rect";
import type { PlanPlacement } from "./placement";
import { downloadBlob } from "./world-file";

/** what a saved plan knows about itself, enough to put it back on the map */
export type PlanGeoref = {
  /** where `rect` lies */
  placement: PlanPlacement;
  /** the marked part, in pixels of the whole image */
  rect: CropRect;
  /** of the whole image; another size means it was edited elsewhere */
  image: Size;
};

const START_OF_IMAGE = 0xffd8;
const START_OF_SCAN = 0xda;
const COMMENT = 0xfe;
/** tells our comment from those of scanners and image programs */
const PREFIX = "carma-site-plan:";
const CRS = "EPSG:25832";

type Segment = { marker: number; start: number; end: number };

/** the parts of a JPEG before its picture data, and the header of that data */
const segmentsOf = (bytes: Uint8Array): Segment[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const segments: Segment[] = [];
  if (bytes.length < 2 || view.getUint16(0) !== START_OF_IMAGE) {
    return segments;
  }
  let start = 2;
  while (start + 4 <= bytes.length && bytes[start] === 0xff) {
    const marker = bytes[start + 1];
    if (marker === 0xff) {
      // padding
      start += 1;
      continue;
    }
    const end = start + 2 + view.getUint16(start + 2);
    if (end > bytes.length) {
      break;
    }
    segments.push({ marker, start, end });
    if (marker === START_OF_SCAN) {
      break;
    }
    start = end;
  }
  return segments;
};

/** the JSON of our comment, undefined for any other segment */
const georefTextOf = (
  bytes: Uint8Array,
  { marker, start, end }: Segment
): string | undefined => {
  if (marker !== COMMENT) {
    return undefined;
  }
  const text = new TextDecoder().decode(bytes.subarray(start + 4, end));
  return text.startsWith(PREFIX) ? text.slice(PREFIX.length) : undefined;
};

/**
 * The same JPEG with `georef` in a comment, in pieces for a Blob; the picture
 * is not compressed again. Throws when `bytes` are no JPEG.
 */
export const withGeoref = (
  bytes: Uint8Array<ArrayBuffer>,
  georef: PlanGeoref
): Uint8Array<ArrayBuffer>[] => {
  const segments = segmentsOf(bytes);
  const scan = segments.find(({ marker }) => marker === START_OF_SCAN);
  if (!scan) {
    throw new Error("Not a JPEG");
  }
  const text = new TextEncoder().encode(
    PREFIX + JSON.stringify({ crs: CRS, ...georef })
  );
  const length = text.length + 2;
  const comment = new Uint8Array(length + 2);
  comment.set([0xff, COMMENT, length >> 8, length & 255]);
  comment.set(text, 4);

  const pieces: Uint8Array<ArrayBuffer>[] = [];
  let from = 0;
  for (const segment of segments) {
    if (georefTextOf(bytes, segment) !== undefined) {
      pieces.push(bytes.subarray(from, segment.start));
      from = segment.end;
    }
  }
  return [
    ...pieces,
    bytes.subarray(from, scan.start),
    comment,
    bytes.subarray(scan.start),
  ];
};

const isBetween = (value: unknown, min: number, max: number): boolean =>
  typeof value === "number" && value >= min && value <= max;

/** the file can come from anywhere */
const isGeoref = (value: PlanGeoref & { crs: string }): boolean => {
  const { crs, placement, rect, image } = value;
  const [east, north] = placement.center;
  return (
    crs === CRS &&
    // where UTM coordinates can lie at all
    isBetween(east, 0, 1e6) &&
    isBetween(north, 0, 1e7) &&
    isBetween(placement.metersPerPixel, Number.MIN_VALUE, 1e3) &&
    isBetween(placement.rotation, -360, 360) &&
    isBetween(image.width, 1, 65535) &&
    isBetween(image.height, 1, 65535) &&
    isBetween(rect.width, 1, image.width) &&
    isBetween(rect.height, 1, image.height) &&
    isBetween(rect.x, 0, image.width - rect.width) &&
    isBetween(rect.y, 0, image.height - rect.height)
  );
};

/** undefined when there is none, or none that can be used */
export const georefOf = (bytes: Uint8Array): PlanGeoref | undefined => {
  for (const segment of segmentsOf(bytes)) {
    const text = georefTextOf(bytes, segment);
    if (text !== undefined) {
      try {
        const value = JSON.parse(text);
        return isGeoref(value)
          ? { placement: value.placement, rect: value.rect, image: value.image }
          : undefined;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
};

export const isJpeg = (file: File): boolean => file.type === "image/jpeg";

/** hands a copy of the scan that knows its place to the browser to save */
export const downloadWithGeoref = async (file: File, georef: PlanGeoref) => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  downloadBlob(
    new Blob(withGeoref(bytes, georef), { type: "image/jpeg" }),
    file.name
  );
};
