import { Vector3 } from "three";
import type { Matrix3RowMajor } from "@carma-commons/math";
import {
  createGcg2016HeightField,
  ecefToCartographic,
  sampleGcg2016HeightField,
} from "@carma-geo/proj";

import type {
  CardinalDirection,
  ObliqueCameraCalibration,
  ObliqueDataset,
  ObliqueImageRecord,
  ObliqueImageRecordMap,
} from "../types";
import { decodeCompactCatalog, type CompactCatalogImage } from "./compactCatalog";
import type { FootprintCollection, FootprintFeature } from "./footprints";
import { wgs84ToDatasetXY, type DatasetConverter } from "./imageRecord";
import {
  degToRad,
  findClosestCardinalIndex,
  getApproximateHeadingBySector,
  getCardinalHeadings,
  radToDeg,
} from "./orientation";
import { calculateUTMConvergence } from "./utmConvergence";

/**
 * A compact catalogue (the 2026 flight) turned into what the legacy loader
 * builds from its JSON and footprints file: one record per image in the
 * dataset's grid, and a footprint per image with `FILENAME` and `ORI`, so
 * the search, the footprint layer and the preview read both flights alike.
 *
 * The catalogue holds ECEF positions, ellipsoidal heights and ECEF
 * world-to-camera rotations. The records want grid x/y, DHHN2016 heights
 * and grid world-to-camera rotations, which is what the 2024 JSON serves;
 * the conversion below reproduces the 2024 JSON from the 2024 catalogue to
 * 1 mm in position and 2e-7 in the rotation.
 *
 * The footprints are the four image corners cast onto a level plane at the
 * height where the image centre's ray meets the ground. Near edges land
 * within a few metres of the DEM-projected 2024 footprints; far edges in
 * hilly parts are 60 to 80 m off.
 */

type Row3 = [number, number, number];
type Mat3 = [Row3, Row3, Row3];

/** records handled per slice before the main thread gets a turn */
const CHUNK_SIZE = 2000;

/** rays flatter than this (z of the unit direction) are tilted down to it */
const MIN_RAY_DESCENT = 0.05;

const ORI_BY_SECTOR: Record<CardinalDirection, string> = {
  0: "NORD",
  1: "OST",
  2: "SUED",
  3: "WEST",
};

const yieldToMainThread = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const multiply = (a: Mat3, b: Mat3): Mat3 =>
  a.map((row) =>
    [0, 1, 2].map(
      (j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]
    )
  ) as Mat3;

const transpose = (a: Mat3): Mat3 =>
  [0, 1, 2].map((i) => [a[0][i], a[1][i], a[2][i]]) as Mat3;

/** rows: the east, north and up unit vectors at a point, in ECEF */
const enuRowsAt = (lonRad: number, latRad: number): Mat3 => {
  const sl = Math.sin(lonRad);
  const cl = Math.cos(lonRad);
  const sp = Math.sin(latRad);
  const cp = Math.cos(latRad);
  return [
    [-sl, cl, 0],
    [-sp * cl, -sp * sl, cp],
    [cp * cl, cp * sl, sp],
  ];
};

/** turns about the vertical axis by `angle`, counter-clockwise */
const rotationZ = (angle: number): Mat3 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [
    [c, -s, 0],
    [s, c, 0],
    [0, 0, 1],
  ];
};

/** the unit world direction of the ray through pixel (px, py) */
const pixelRay = (
  worldToCamera: Mat3,
  camera: ObliqueCameraCalibration,
  px: number,
  py: number
): Row3 => {
  const [ppx, ppy] = camera.principalPointPx;
  const c: Row3 = [px - ppx, -(py - ppy), -camera.focalLengthPx];
  const m = worldToCamera;
  const w: Row3 = [
    m[0][0] * c[0] + m[1][0] * c[1] + m[2][0] * c[2],
    m[0][1] * c[0] + m[1][1] * c[1] + m[2][1] * c[2],
    m[0][2] * c[0] + m[1][2] * c[1] + m[2][2] * c[2],
  ];
  const length = Math.hypot(w[0], w[1], w[2]);
  return [w[0] / length, w[1] / length, w[2] / length];
};

/** where a ray from `origin` meets the level plane at height `groundZ` */
const hitPlane = (origin: Row3, ray: Row3, groundZ: number): [number, number] => {
  let [dx, dy, dz] = ray;
  if (dz > -MIN_RAY_DESCENT) {
    const horizontal = Math.hypot(dx, dy) || 1;
    const scale = Math.sqrt(1 - MIN_RAY_DESCENT ** 2) / horizontal;
    dx *= scale;
    dy *= scale;
    dz = -MIN_RAY_DESCENT;
  }
  const t = (groundZ - origin[2]) / dz;
  return [origin[0] + t * dx, origin[1] + t * dy];
};

type Pose = {
  id: string;
  image: CompactCatalogImage;
  camera: ObliqueCameraCalibration;
  lonDeg: number;
  latDeg: number;
  ellipsoidalHeight: number;
  /** world-to-camera with the world in true east/north/up */
  enuToCamera: Mat3;
};

const toPose = (
  id: string,
  image: CompactCatalogImage,
  camera: ObliqueCameraCalibration
): Pose => {
  const [x, y, z] = image.cameraEcefMeters;
  const { longitude, latitude, altitude } = ecefToCartographic(
    new Vector3(x, y, z)
  );
  const lonRad = longitude as number;
  const latRad = latitude as number;
  const enuToCamera = multiply(
    image.rotationMatrixRows as Mat3,
    transpose(enuRowsAt(lonRad, latRad))
  );
  return {
    id,
    image,
    camera,
    lonDeg: radToDeg(lonRad),
    latDeg: radToDeg(latRad),
    ellipsoidalHeight: altitude as number,
    enuToCamera,
  };
};

const boundsOf = (poses: readonly Pose[]) => {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { lonDeg, latDeg } of poses) {
    west = Math.min(west, lonDeg);
    east = Math.max(east, lonDeg);
    south = Math.min(south, latDeg);
    north = Math.max(north, latDeg);
  }
  const margin = 0.01;
  return {
    west: west - margin,
    south: south - margin,
    east: east + margin,
    north: north + margin,
  };
};

const median = (values: number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};

export type CompactData = {
  imageRecords: ObliqueImageRecordMap;
  footprintData: FootprintCollection;
};

export const buildCompactData = async (
  bytes: Uint8Array,
  dataset: ObliqueDataset,
  converter: DatasetConverter
): Promise<CompactData> => {
  const started = performance.now();
  const cameras = dataset.cameras ?? {};
  const catalog = decodeCompactCatalog(bytes);

  const poses: Pose[] = [];
  const entries = Object.entries(catalog.images);
  for (let i = 0; i < entries.length; i++) {
    const [id, image] = entries[i];
    const camera = cameras[image.cameraId];
    if (camera) poses.push(toPose(id, image, camera));
    if (i % CHUNK_SIZE === CHUNK_SIZE - 1) await yieldToMainThread();
  }

  const heightField = await createGcg2016HeightField(boundsOf(poses));
  const cardinalHeadings = getCardinalHeadings(
    degToRad(dataset.headingOffsetDeg)
  );
  const headingOffsetRad = degToRad(dataset.headingOffsetDeg);

  // where the slant range is missing, the ground sits as far below the
  // camera as it does for the others
  const heightsAboveGround: number[] = [];

  const imageRecords: ObliqueImageRecordMap = new Map();
  const grounds: {
    record: ObliqueImageRecord;
    pose: Pose;
    worldToCamera: Mat3;
    groundZ: number | null;
  }[] = [];

  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i];
    const { id, image, camera, lonDeg, latDeg } = pose;
    const [x, y] = wgs84ToDatasetXY(converter, lonDeg, latDeg);
    const z =
      pose.ellipsoidalHeight -
      sampleGcg2016HeightField(heightField, lonDeg, latDeg);
    const worldToCamera = multiply(
      pose.enuToCamera,
      rotationZ(-calculateUTMConvergence(lonDeg, latDeg))
    );

    // the optical axis is the camera's -z, so its world direction is -row 2
    const axis = pose.enuToCamera[2];
    const sector = findClosestCardinalIndex(
      Math.atan2(-axis[0], -axis[1]),
      cardinalHeadings
    );

    const record: ObliqueImageRecord = {
      id,
      cameraId: image.cameraId,
      lineIndex: image.lineIndex,
      waypointIndex: image.waypointIndex,
      photoIndex: image.waypointIndex,
      stationId: image.stationId,
      x,
      y,
      z,
      m: worldToCamera as Matrix3RowMajor,
      centerWGS84: [lonDeg, latDeg, z],
      fallbackHeading: getApproximateHeadingBySector(sector, headingOffsetRad),
      sector,
    };
    imageRecords.set(id, record);

    let groundZ: number | null = null;
    const range = image.sensorGroundRangeMeters;
    if (range !== null) {
      const center = pixelRay(
        worldToCamera,
        camera,
        (camera.widthPx - 1) / 2,
        (camera.heightPx - 1) / 2
      );
      groundZ = z + range * center[2];
      heightsAboveGround.push(z - groundZ);
    }
    grounds.push({ record, pose, worldToCamera, groundZ });
    if (i % CHUNK_SIZE === CHUNK_SIZE - 1) await yieldToMainThread();
  }

  const fallbackHeightAboveGround = median(heightsAboveGround);
  const features: FootprintFeature[] = [];
  for (let i = 0; i < grounds.length; i++) {
    const { record, pose, worldToCamera } = grounds[i];
    const { camera } = pose;
    const groundZ = grounds[i].groundZ ?? record.z - fallbackHeightAboveGround;
    const origin: Row3 = [record.x, record.y, record.z];
    const corners = (
      [
        [0, 0],
        [camera.widthPx, 0],
        [camera.widthPx, camera.heightPx],
        [0, camera.heightPx],
      ] as const
    ).map(([px, py]) => {
      const [gx, gy] = hitPlane(
        origin,
        pixelRay(worldToCamera, camera, px, py),
        groundZ
      );
      const [lon, lat] = converter.forward([gx, gy] as unknown as Parameters<
        DatasetConverter["forward"]
      >[0]) as unknown as [number, number];
      return [lon, lat];
    });
    features.push({
      type: "Feature",
      properties: { FILENAME: record.id, ORI: ORI_BY_SECTOR[record.sector] },
      geometry: { type: "Polygon", coordinates: [[...corners, corners[0]]] },
    });
    if (i % CHUNK_SIZE === CHUNK_SIZE - 1) await yieldToMainThread();
  }

  console.info(
    `[OBLIQUE] ${imageRecords.size} image records from the compact catalogue ${
      catalog.seriesId
    } in ${Math.round(performance.now() - started)} ms`
  );
  return {
    imageRecords,
    footprintData: { type: "FeatureCollection", features },
  };
};
