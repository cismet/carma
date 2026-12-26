import type { Matrix3RowMajor, Vector3Arr } from "@carma-commons/math";

import type { InteriorOrientationOffset, ObliquePose } from "../types";
import { degToRad } from "./cameraMath";
import { computePose } from "./exteriorOrientation";
import type { DatasetConverter } from "./imageRecord";
import { calculateUTMConvergence } from "./utmConvergence";

/**
 * A photo dropped onto the map, shown like an oblique image of a flight:
 * the camera flies to where the photo was taken and the photo lies over
 * the map. Where it was taken comes from the JPEG's own metadata:
 *
 * - EXIF `UserComment` holding a `carma-pose/1` JSON: the exact pose of a
 *   registered photo (position in EPSG:25832, DHHN2016 height, rotation
 *   world to camera with the camera's x right, y down, z forward, focal
 *   length and principal point in pixels)
 * - otherwise what drone photos carry: EXIF GPS position and altitude, the
 *   DJI gimbal angles in XMP and the 35 mm equivalent focal length
 *
 * The photo is taken as distortion free (pinhole).
 */

export type DroppedImage = {
  /** the file name, as the preview's id */
  id: string;
  /** object url of the dropped file */
  src: string;
  pose: ObliquePose;
  /** camera height, DHHN2016 metres */
  z: number;
  widthPx: number;
  heightPx: number;
  /** tan of the half field of view along the long edge */
  scaleFactor: number;
  offsets: InteriorOrientationOffset;
  /** which metadata the pose came from */
  source: "carma-pose" | "exif-xmp";
};

type CarmaPose = {
  type: "carma-pose/1";
  crs: string;
  x: number;
  y: number;
  z: number;
  R_world_to_cam: Matrix3RowMajor;
  f_px: number;
  cx?: number;
  cy?: number;
  width?: number;
  height?: number;
};

export type JpegPoseMetadata = {
  carmaPose: CarmaPose | null;
  gps: { latitude: number; longitude: number; altitude: number | null } | null;
  imgDirectionDeg: number | null;
  focalLength35mm: number | null;
  pixelWidth: number | null;
  pixelHeight: number | null;
  gimbal: {
    yawDeg: number;
    pitchDeg: number;
    rollDeg: number;
  } | null;
  absoluteAltitude: number | null;
};

// --- reading the JPEG -------------------------------------------------------

const EXIF_HEADER = "Exif\0\0";
const XMP_HEADER = "http://ns.adobe.com/xap/1.0/\0";

const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_USER_COMMENT = 0x9286;
const TAG_FOCAL_35MM = 0xa405;
const TAG_PIXEL_X = 0xa002;
const TAG_PIXEL_Y = 0xa003;
const GPS_LAT_REF = 1;
const GPS_LAT = 2;
const GPS_LON_REF = 3;
const GPS_LON = 4;
const GPS_ALT_REF = 5;
const GPS_ALT = 6;
const GPS_IMG_DIRECTION = 0x11;

/** bytes per value of each TIFF type */
const TYPE_SIZE: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  9: 4,
  10: 8,
};

type IfdEntry = { type: number; count: number; valueOffset: number };

const asciiAt = (view: DataView, offset: number, length: number): string => {
  let text = "";
  for (let i = 0; i < length && offset + i < view.byteLength; i++) {
    text += String.fromCharCode(view.getUint8(offset + i));
  }
  return text;
};

class TiffReader {
  constructor(
    private readonly view: DataView,
    /** where the TIFF header starts in the view */
    private readonly base: number,
    private readonly little: boolean
  ) {}

  static open(view: DataView, base: number): TiffReader | null {
    const order = asciiAt(view, base, 2);
    if (order !== "II" && order !== "MM") return null;
    const reader = new TiffReader(view, base, order === "II");
    return reader.u16(2) === 42 ? reader : null;
  }

  u16(offset: number): number {
    return this.view.getUint16(this.base + offset, this.little);
  }

  u32(offset: number): number {
    return this.view.getUint32(this.base + offset, this.little);
  }

  firstIfdOffset(): number {
    return this.u32(4);
  }

  /** one IFD's entries by tag; values that fit in four bytes stay inline */
  readIfd(offset: number): Map<number, IfdEntry> {
    const entries = new Map<number, IfdEntry>();
    if (this.base + offset + 2 > this.view.byteLength) return entries;
    const count = this.u16(offset);
    for (let i = 0; i < count; i++) {
      const at = offset + 2 + i * 12;
      if (this.base + at + 12 > this.view.byteLength) break;
      const type = this.u16(at + 2);
      const valueCount = this.u32(at + 4);
      const size = (TYPE_SIZE[type] ?? 1) * valueCount;
      entries.set(this.u16(at), {
        type,
        count: valueCount,
        valueOffset: size <= 4 ? at + 8 : this.u32(at + 8),
      });
    }
    return entries;
  }

  numbers(entry: IfdEntry | undefined): number[] {
    if (!entry) return [];
    const values: number[] = [];
    for (let i = 0; i < entry.count; i++) {
      const at = entry.valueOffset + i * (TYPE_SIZE[entry.type] ?? 1);
      switch (entry.type) {
        case 1:
        case 7:
          values.push(this.view.getUint8(this.base + at));
          break;
        case 3:
          values.push(this.u16(at));
          break;
        case 4:
          values.push(this.u32(at));
          break;
        case 9:
          values.push(this.view.getInt32(this.base + at, this.little));
          break;
        case 5: {
          const denominator = this.u32(at + 4);
          values.push(denominator ? this.u32(at) / denominator : NaN);
          break;
        }
        case 10: {
          const denominator = this.view.getInt32(
            this.base + at + 4,
            this.little
          );
          values.push(
            denominator
              ? this.view.getInt32(this.base + at, this.little) / denominator
              : NaN
          );
          break;
        }
        default:
          return values;
      }
    }
    return values;
  }

  ascii(entry: IfdEntry | undefined): string {
    if (!entry) return "";
    return asciiAt(
      this.view,
      this.base + entry.valueOffset,
      entry.count
    ).replace(/\0+$/, "");
  }

  /** UserComment: an 8 byte character code, then the text */
  userComment(entry: IfdEntry | undefined): string {
    if (!entry || entry.count <= 8) return "";
    const start = this.base + entry.valueOffset;
    const code = asciiAt(this.view, start, 8);
    const bytes = new Uint8Array(
      this.view.buffer,
      this.view.byteOffset + start + 8,
      Math.min(entry.count - 8, this.view.byteLength - start - 8)
    );
    if (code.startsWith("UNICODE")) {
      return new TextDecoder(this.little ? "utf-16le" : "utf-16be").decode(
        bytes
      );
    }
    return new TextDecoder("utf-8").decode(bytes);
  }
}

const dmsToDegrees = (dms: number[], ref: string): number | null => {
  if (dms.length < 3 || dms.some((value) => !Number.isFinite(value))) {
    return null;
  }
  const degrees = dms[0] + dms[1] / 60 + dms[2] / 3600;
  return ref === "S" || ref === "W" ? -degrees : degrees;
};

const xmpNumber = (xmp: string, name: string): number | null => {
  const match =
    new RegExp(`${name}="([-+0-9.eE]+)"`).exec(xmp) ??
    new RegExp(`<${name}>([-+0-9.eE]+)</${name}>`).exec(xmp);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
};

const parseCarmaPose = (text: string): CarmaPose | null => {
  const trimmed = text.replace(/\0+$/, "").trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<CarmaPose>;
    if (
      parsed.type !== "carma-pose/1" ||
      typeof parsed.x !== "number" ||
      typeof parsed.y !== "number" ||
      typeof parsed.z !== "number" ||
      typeof parsed.f_px !== "number" ||
      !Array.isArray(parsed.R_world_to_cam) ||
      parsed.R_world_to_cam.length !== 3
    ) {
      return null;
    }
    return parsed as CarmaPose;
  } catch {
    return null;
  }
};

/** the pose-relevant metadata of a JPEG; null for anything that is not one */
export const readJpegPoseMetadata = (
  buffer: ArrayBuffer
): JpegPoseMetadata | null => {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;

  const result: JpegPoseMetadata = {
    carmaPose: null,
    gps: null,
    imgDirectionDeg: null,
    focalLength35mm: null,
    pixelWidth: null,
    pixelHeight: null,
    gimbal: null,
    absoluteAltitude: null,
  };

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    // start of scan: the metadata segments all come before it
    if (marker === 0xda || marker === 0xd9) break;
    const length = view.getUint16(offset + 2);
    const segmentStart = offset + 4;
    if (marker === 0xe1) {
      if (asciiAt(view, segmentStart, EXIF_HEADER.length) === EXIF_HEADER) {
        readExif(view, segmentStart + EXIF_HEADER.length, result);
      } else if (
        asciiAt(view, segmentStart, XMP_HEADER.length) === XMP_HEADER
      ) {
        const xmpBytes = new Uint8Array(
          buffer,
          segmentStart + XMP_HEADER.length,
          Math.max(0, length - 2 - XMP_HEADER.length)
        );
        readXmp(new TextDecoder("utf-8").decode(xmpBytes), result);
      }
    }
    offset += 2 + length;
  }
  return result;
};

const readExif = (
  view: DataView,
  tiffStart: number,
  result: JpegPoseMetadata
): void => {
  const tiff = TiffReader.open(view, tiffStart);
  if (!tiff) return;
  const ifd0 = tiff.readIfd(tiff.firstIfdOffset());

  const exifPointer = tiff.numbers(ifd0.get(TAG_EXIF_IFD))[0];
  if (exifPointer) {
    const exif = tiff.readIfd(exifPointer);
    result.carmaPose = parseCarmaPose(
      tiff.userComment(exif.get(TAG_USER_COMMENT))
    );
    result.focalLength35mm = tiff.numbers(exif.get(TAG_FOCAL_35MM))[0] ?? null;
    result.pixelWidth = tiff.numbers(exif.get(TAG_PIXEL_X))[0] ?? null;
    result.pixelHeight = tiff.numbers(exif.get(TAG_PIXEL_Y))[0] ?? null;
  }

  const gpsPointer = tiff.numbers(ifd0.get(TAG_GPS_IFD))[0];
  if (gpsPointer) {
    const gps = tiff.readIfd(gpsPointer);
    const latitude = dmsToDegrees(
      tiff.numbers(gps.get(GPS_LAT)),
      tiff.ascii(gps.get(GPS_LAT_REF))
    );
    const longitude = dmsToDegrees(
      tiff.numbers(gps.get(GPS_LON)),
      tiff.ascii(gps.get(GPS_LON_REF))
    );
    const altitudeValue = tiff.numbers(gps.get(GPS_ALT))[0];
    const belowSeaLevel = tiff.numbers(gps.get(GPS_ALT_REF))[0] === 1;
    if (latitude !== null && longitude !== null) {
      result.gps = {
        latitude,
        longitude,
        altitude: Number.isFinite(altitudeValue)
          ? belowSeaLevel
            ? -altitudeValue
            : altitudeValue
          : null,
      };
    }
    const direction = tiff.numbers(gps.get(GPS_IMG_DIRECTION))[0];
    result.imgDirectionDeg = Number.isFinite(direction) ? direction : null;
  }
};

const readXmp = (xmp: string, result: JpegPoseMetadata): void => {
  const pitchDeg = xmpNumber(xmp, "drone-dji:GimbalPitchDegree");
  const yawDeg =
    xmpNumber(xmp, "drone-dji:GimbalYawDegree") ??
    xmpNumber(xmp, "drone-dji:FlightYawDegree");
  if (pitchDeg !== null && yawDeg !== null) {
    result.gimbal = {
      yawDeg,
      pitchDeg,
      rollDeg: xmpNumber(xmp, "drone-dji:GimbalRollDegree") ?? 0,
    };
  }
  result.absoluteAltitude = xmpNumber(xmp, "drone-dji:AbsoluteAltitude");
};

// --- from metadata to a pose -------------------------------------------------

/** the 35 mm frame's diagonal, which the CIPA 35 mm equivalent refers to */
const FULL_FRAME_DIAGONAL_MM = Math.hypot(36, 24);

const negate = (v: Vector3Arr): Vector3Arr => [-v[0], -v[1], -v[2]];

/**
 * The pose of a camera given by compass yaw, gimbal pitch (negative looks
 * down) and roll (positive turns the image's right side down), the DJI
 * gimbal convention.
 */
const poseFromGimbal = (
  longitude: number,
  latitude: number,
  z: number,
  { yawDeg, pitchDeg, rollDeg }: NonNullable<JpegPoseMetadata["gimbal"]>
): ObliquePose => {
  const bearing = degToRad(yawDeg);
  const elevation = degToRad(pitchDeg);
  const roll = degToRad(rollDeg);
  const direction: Vector3Arr = [
    Math.sin(bearing) * Math.cos(elevation),
    Math.cos(bearing) * Math.cos(elevation),
    Math.sin(elevation),
  ];
  const levelUp: Vector3Arr = [
    -Math.sin(bearing) * Math.sin(elevation),
    -Math.cos(bearing) * Math.sin(elevation),
    Math.cos(elevation),
  ];
  const right: Vector3Arr = [Math.cos(bearing), -Math.sin(bearing), 0];
  const up: Vector3Arr = [
    Math.cos(roll) * levelUp[0] + Math.sin(roll) * right[0],
    Math.cos(roll) * levelUp[1] + Math.sin(roll) * right[1],
    Math.cos(roll) * levelUp[2] + Math.sin(roll) * right[2],
  ];
  return {
    longitude,
    latitude,
    z,
    bearingDeg: ((yawDeg % 360) + 360) % 360,
    pitchDeg: 90 + pitchDeg,
    rollDeg,
    direction,
    up,
    utmConvergenceRad: calculateUTMConvergence(longitude, latitude),
  };
};

export class DroppedImageError extends Error {}

/**
 * The dropped photo as the viewer shows it. `naturalWidth`/`naturalHeight`
 * are the decoded photo's size, which wins over what the metadata says.
 */
export const droppedImageFromMetadata = (
  meta: JpegPoseMetadata,
  {
    id,
    src,
    naturalWidth,
    naturalHeight,
    converter,
  }: {
    id: string;
    src: string;
    naturalWidth: number;
    naturalHeight: number;
    /** EPSG:25832 to WGS84 */
    converter: DatasetConverter;
  }
): DroppedImage => {
  const longEdge = Math.max(naturalWidth, naturalHeight);
  const carma = meta.carmaPose;

  if (carma) {
    if (carma.crs !== "EPSG:25832") {
      throw new DroppedImageError(`CRS ${carma.crs} wird nicht unterstützt`);
    }
    // the pixel values belong to the size the pose was solved at
    const scale = carma.width ? naturalWidth / carma.width : 1;
    const focalPx = carma.f_px * scale;
    const cx = (carma.cx ?? naturalWidth / 2 / scale) * scale;
    const cy = (carma.cy ?? naturalHeight / 2 / scale) * scale;
    const [longitude, latitude] = converter.forward([
      carma.x,
      carma.y,
    ] as unknown as Parameters<DatasetConverter["forward"]>[0]) as unknown as [
      number,
      number
    ];
    const [right, down, forward] = carma.R_world_to_cam;
    // `computePose` reads the served layout: row 2 looks backwards, the up
    // row is negated
    const pose = computePose(
      {
        id,
        x: carma.x,
        y: carma.y,
        z: carma.z,
        m: [right, down, negate(forward)] as Matrix3RowMajor,
        cameraId: "dropped",
        photoIndex: 0,
        lineIndex: 0,
        waypointIndex: 0,
        stationId: "",
      },
      [longitude, latitude],
      { rowIndex: 1, negate: false }
    );
    return {
      id,
      src,
      pose,
      z: carma.z,
      widthPx: naturalWidth,
      heightPx: naturalHeight,
      scaleFactor: longEdge / 2 / focalPx,
      offsets: {
        xOffset: 0.5 - cx / naturalWidth,
        yOffset: 0.5 - cy / naturalHeight,
      },
      source: "carma-pose",
    };
  }

  const { gps, gimbal } = meta;
  if (!gps) {
    throw new DroppedImageError("Das Bild hat keine GPS-Position");
  }
  if (!gimbal) {
    throw new DroppedImageError("Das Bild hat keine Blickrichtung (Gimbal)");
  }
  const z = gps.altitude ?? meta.absoluteAltitude;
  if (z === null) {
    throw new DroppedImageError("Das Bild hat keine Aufnahmehöhe");
  }
  if (!meta.focalLength35mm) {
    throw new DroppedImageError("Das Bild hat keine Brennweite (35 mm)");
  }
  // CIPA: the 35 mm equivalent gives the same diagonal angle as on full frame
  const diagonalPx = Math.hypot(naturalWidth, naturalHeight);
  const focalPx = (meta.focalLength35mm * diagonalPx) / FULL_FRAME_DIAGONAL_MM;
  return {
    id,
    src,
    pose: poseFromGimbal(gps.longitude, gps.latitude, z, gimbal),
    z,
    widthPx: naturalWidth,
    heightPx: naturalHeight,
    scaleFactor: longEdge / 2 / focalPx,
    offsets: { xOffset: 0, yOffset: 0 },
    source: "exif-xmp",
  };
};

const decodeSize = (src: string): Promise<{ width: number; height: number }> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () =>
      reject(new DroppedImageError("Das Bild lässt sich nicht öffnen"));
    img.src = src;
  });

/** a dropped file to the image the viewer shows; the caller revokes `src` */
export const loadDroppedImage = async (
  file: File,
  converter: DatasetConverter
): Promise<DroppedImage> => {
  const meta = readJpegPoseMetadata(await file.arrayBuffer());
  if (!meta) throw new DroppedImageError("Nur JPEG-Bilder werden unterstützt");
  const src = URL.createObjectURL(file);
  try {
    const { width, height } = await decodeSize(src);
    return droppedImageFromMetadata(meta, {
      id: file.name,
      src,
      naturalWidth: width,
      naturalHeight: height,
      converter,
    });
  } catch (error) {
    URL.revokeObjectURL(src);
    throw error;
  }
};

/** whether a drag carries files at all, before they can be read */
export const dragHasFiles = (event: DragEvent): boolean =>
  !!event.dataTransfer &&
  Array.from(event.dataTransfer.types).includes("Files");

/** the first JPEG of a drop */
export const jpegOfDrop = (event: DragEvent): File | null =>
  Array.from(event.dataTransfer?.files ?? []).find(
    (file) => file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name)
  ) ?? null;
