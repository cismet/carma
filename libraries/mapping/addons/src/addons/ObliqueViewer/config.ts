import { Easing } from "@carma-commons/math";
import {
  OBLIQUE_2024_EXT_ORI_UTM32_URI,
  OBLIQUE_2024_FPRFC_GEOJSON_URI,
  OBLIQUE_2024_PREVIEW_PATH,
  OBLIQUE_2026_CATALOG_URI,
  OBLIQUE_2026_PATH,
} from "@carma-commons/resources";
import { CardinalDirectionClockwise } from "@carma-geo/data-structures";
import type { Positions } from "@carma-mapping/map-controls-layout";

import { PREVIEW_QUALITY } from "./constants";
import type {
  InteriorOrientationOffset,
  ObliqueBackdropLook,
  ObliqueCameraCalibration,
  ObliqueDataset,
  ObliqueHeightDatum,
  UpVectorMapping,
} from "./types";

/**
 * What a route declares to mount the viewer. Everything about a flight is
 * data in its dataset; a route that wants the Wuppertal flights declares the
 * bare kind. The dataset fields given here go on top of every flight.
 */
export type ObliqueViewerConfig = Partial<ObliqueDataset> & {
  /**
   * The flights the user switches between, the first one being the default.
   * Default: Wuppertal 2024 and 2026 (`WUPPERTAL_OBLIQUE_DATASETS`).
   */
  datasets?: ObliqueDataset[];
  /**
   * Whether the control column gets a button toggling the viewer. Default:
   * true; the row in the layer bar is the addon's face while it runs, the
   * button is how it is started.
   */
  showControl?: boolean;
  /** Corner the button is registered in. Default: "topleft" */
  controlPosition?: Positions;
  /** Sort order within that corner. Default: 82 */
  controlOrder?: number;
  /**
   * Whether the app header gets a button toggling the viewer, through
   * `<AppHeaderControl>`. Default: true; an app without an
   * `<AppHeaderControls />` outlet in its header shows nothing.
   */
  showHeaderControl?: boolean;
  /** Position among the header's addon buttons. Default: 0 */
  headerControlOrder?: number;
  /**
   * `localStorage` entry the viewer's state is kept in across reloads.
   * Default: one entry shared by every route (`OBLIQUE_STATE_STORAGE_KEY`).
   */
  storageKey?: string;
  /**
   * Which frame the exterior orientations' z counts from. "dhhn2016" uses it
   * as served against the terrain; "ellipsoidal" converts it first. Default:
   * "dhhn2016".
   */
  heightDatum?: ObliqueHeightDatum;
  /** metres added to every camera altitude, for fine tuning. Default: 0 */
  heightOffset?: number;
};

/** the MapLibre terrain source the viewer switches on while it runs */
export const DEFAULT_CONTROL_POSITION: Positions = "topleft";
/** geoportal's topleft column: terrain 80, flood 83, time series 85 */
export const DEFAULT_CONTROL_ORDER = 82;

/**
 * How far the buttons on the preview image keep from the map's edges once
 * the image is bigger than the screen. The map runs under the app's chrome:
 * the header along the top, the control column on the left.
 */
export const IMAGE_ACTIONS_SCREEN_INSET = {
  top: 70,
  right: 12,
  bottom: 12,
  left: 60,
} as const;

/** where the image's feedback button mails to, and how the mail is headed */
export const FEEDBACK_MAIL = {
  emailAddress: "geodatenzentrum@stadt.wuppertal.de",
  subjectPrefix: "Datenschutzprüfung Luftbildschrägaufnahme",
  productName: "Luftbildschrägaufnahmen",
  portalName: "Wuppertaler Geodatenportal",
} as const;

/**
 * tan of the half field of view along the sensor's long edge: the preview's
 * long edge in pixels is twice the focal length in pixels times this. The
 * value was tuned against the map rather than computed from the calibration
 * (which gives 0.2458); keep it.
 */
export const PREVIEW_IMAGE_BASE_SCALE_FACTOR = 0.2462;

/** the white frame around the preview photo, CSS pixels */
export const PREVIEW_FRAME_PX = 2;

export const BACKDROP_LOOK_DEFAULT: ObliqueBackdropLook = {
  brightness: 125,
  contrast: 95,
  saturation: 85,
};

export const BACKDROP_LOOK_BOUNDS: Record<
  keyof ObliqueBackdropLook,
  [min: number, max: number]
> = {
  brightness: [50, 150],
  contrast: [50, 150],
  saturation: [0, 200],
};

const CAMERA_ID_TO_DIRECTION = {
  // even flight lines
  EVEN: {
    "170": CardinalDirectionClockwise.East,
    "171": CardinalDirectionClockwise.South,
    "174": CardinalDirectionClockwise.West,
    "176": CardinalDirectionClockwise.North,
  },
  // odd flight lines, flown the other way
  ODD: {
    "170": CardinalDirectionClockwise.West,
    "171": CardinalDirectionClockwise.North,
    "174": CardinalDirectionClockwise.East,
    "176": CardinalDirectionClockwise.South,
  },
} as const;

// Row 2 is the optical axis, so it can never be the image's up: the
// landscape cameras (forward, rear) take it from row 0, the portrait ones
// (right, left) from row 1, each signed so the far side is on top.
const CAMERA_ID_TO_UP_VECTOR = {
  "170": { rowIndex: 0, negate: true }, // forward
  "171": { rowIndex: 1, negate: false }, // right
  "174": { rowIndex: 0, negate: false }, // rear
  "176": { rowIndex: 1, negate: true }, // left
} as const;

type InteriorOrientation = {
  principalPointX: number;
  principalPointY: number;
  columns: number;
  rows: number;
};

/**
 * From the camera calibration in the flight's project file: principal point
 * and sensor size per camera. iXM-RS150F, 3.76 µm pixels, ~110 mm lenses.
 */
const INTERIOR_ORIENTATIONS: Record<string, InteriorOrientation> = {
  "170": {
    principalPointX: 7102.5638,
    principalPointY: 5313,
    columns: 14204,
    rows: 10652,
  },
  "171": {
    principalPointX: 5347.5745,
    principalPointY: 7078.0957,
    columns: 10652,
    rows: 14204,
  },
  "174": {
    principalPointX: 7120.6489,
    principalPointY: 5336.9362,
    columns: 14204,
    rows: 10652,
  },
  "176": {
    principalPointX: 5351.5638,
    principalPointY: 7099.9043,
    columns: 10652,
    rows: 14204,
  },
};

/** how far the principal point sits from the sensor centre, in unit space */
const offsetFromInteriorOrientation = ({
  principalPointX,
  principalPointY,
  columns,
  rows,
}: InteriorOrientation): InteriorOrientationOffset => ({
  xOffset: 1 - principalPointX / (columns * 0.5),
  yOffset: 1 - principalPointY / (rows * 0.5),
});

const INTERIOR_ORIENTATION_OFFSETS = Object.fromEntries(
  Object.entries(INTERIOR_ORIENTATIONS).map(([id, intOri]) => [
    id,
    offsetFromInteriorOrientation(intOri),
  ])
) as Record<string, InteriorOrientationOffset>;

/** the Wuppertal 2024 flight, as the Cesium viewer had it configured */
export const WUPPERTAL_OBLIQUE_2024: ObliqueDataset = {
  id: "wuppertal-2024",
  label: "2024",
  title: "Befliegung März 2024",
  metadataFormat: "legacy",
  exteriorOrientationsURI: OBLIQUE_2024_EXT_ORI_UTM32_URI,
  footprintsURI: OBLIQUE_2024_FPRFC_GEOJSON_URI,
  crs: "EPSG:25832",
  previewPath: OBLIQUE_2024_PREVIEW_PATH,
  avifPyramidPath: `${OBLIQUE_2024_PREVIEW_PATH}/image`,
  previewQualityLevel: PREVIEW_QUALITY.LEVEL_3,
  hqQualityLevel: PREVIEW_QUALITY.LEVEL_2,
  downloadQualityLevel: PREVIEW_QUALITY.LEVEL_1,
  cameraHeightAboveCenter: 700,
  minFovDeg: 10,
  // wider, and at an oblique tilt the view reaches past the horizon
  maxFovDeg: 60,
  headingOffsetDeg: -34.3,
  cameraIdToDirection: CAMERA_ID_TO_DIRECTION,
  cameraIdToUpVector: CAMERA_ID_TO_UP_VECTOR,
  interiorOrientationOffsets: INTERIOR_ORIENTATION_OFFSETS,
  sensorSizes: Object.fromEntries(
    Object.entries(INTERIOR_ORIENTATIONS).map(([id, { columns, rows }]) => [
      id,
      { widthPx: columns, heightPx: rows },
    ])
  ),
  numNearestImages: 200,
  maxDistanceMeters: 5000,
  animations: {
    enterObliqueMode: {
      duration: 2000,
      easingFunction: Easing.EXPONENTIAL_IN_OUT,
    },
    flyToExteriorOrientation: {
      duration: 800,
      easingFunction: Easing.QUADRATIC_IN,
    },
    flyToNextImage: {
      delay: 0,
      duration: 100,
      easingFunction: Easing.LINEAR_NONE,
    },
    flyToRotatedImage: {
      duration: 1800,
      easingFunction: Easing.CUBIC_IN_OUT,
    },
    rotateCamera: {
      duration: 1000,
      easingFunction: Easing.CUBIC_IN_OUT,
    },
    leaveObliqueMode: {
      duration: 1100,
      easingFunction: Easing.CUBIC_IN_OUT,
    },
    outlineFadeOut: {
      delay: 500,
      duration: 300,
      easingFunction: Easing.QUADRATIC_IN_OUT,
    },
  },
  footprintsStyle: {
    outlineColor: "#ffffff",
    outlineWidth: 8,
    outlineOpacity: 0.85,
    // a hint of the area the photo covers, fainter than #822's 0.08
    fillOpacity: 0.05,
  },
  imagePreviewStyle: {
    backdropColor: "rgba(0, 0, 0, 0.13)",
    border: `${PREVIEW_FRAME_PX}px solid rgba(255, 255, 255, 0.9)`,
    boxShadow: "0 0 50px rgba(255, 255, 255, 0.8)",
  },
};

/**
 * The 2026 flight's four oblique cameras (the nadir camera is left out),
 * from the calibration in the flight's series config
 * (`https://wupp-oblique.cismet.de/series-config-ecef-v2.json`): 124 mm
 * lenses, 355.87 pixels per millimetre. The side cameras' principal point
 * sits a sixth of the image height above the centre.
 */
const CAMERAS_2026: Record<string, ObliqueCameraCalibration> = {
  O42_434S024481410408_skyup_FW: {
    widthPx: 19136,
    heightPx: 12736,
    principalPointPx: [9567.5, 6367.5],
    focalLengthPx: 44128.113879004,
  },
  O42_434S024481410408_skyup_BW: {
    widthPx: 19136,
    heightPx: 12736,
    principalPointPx: [9567.5, 6367.5],
    focalLengthPx: 44128.113879004,
  },
  O42_434S024481410408_skyup_LE: {
    widthPx: 12736,
    heightPx: 19136,
    principalPointPx: [6367.5, 6364.653],
    focalLengthPx: 44128.113879004,
  },
  O42_434S024481410408_skyup_RI: {
    widthPx: 12736,
    heightPx: 19136,
    principalPointPx: [6367.5, 6364.653],
    focalLengthPx: 44128.113879004,
  },
};

/** the image's up is the camera's y axis for every 2026 camera, as in the series config */
const UP_VECTOR_2026: UpVectorMapping = { rowIndex: 1, negate: true };

/**
 * The principal point's offset from the image centre as a fraction of the
 * image size, which is what the preview's translate takes.
 */
const offsetFromCalibration = ({
  widthPx,
  heightPx,
  principalPointPx: [x, y],
}: ObliqueCameraCalibration): InteriorOrientationOffset => ({
  xOffset: ((widthPx - 1) / 2 - x) / widthPx,
  yOffset: ((heightPx - 1) / 2 - y) / heightPx,
});

/**
 * The Wuppertal 2026 flight: the same strips as 2024 (the cameras look
 * along the same four headings, 34° off north), served as one compact
 * catalogue, AVIF pyramids and the JPEG levels. An image whose JPEGs are
 * not there yet shows its pyramid and greys out open and download.
 */
export const WUPPERTAL_OBLIQUE_2026: ObliqueDataset = {
  ...WUPPERTAL_OBLIQUE_2024,
  id: "wuppertal-2026",
  label: "2026",
  title: "Befliegung April 2026",
  metadataFormat: "compact",
  exteriorOrientationsURI: OBLIQUE_2026_CATALOG_URI,
  footprintsURI: undefined,
  cameras: CAMERAS_2026,
  sensorSizes: undefined,
  previewPath: OBLIQUE_2026_PATH,
  avifPyramidPath: `${OBLIQUE_2026_PATH}/image`,
  previewScaleFactor: 19136 / 2 / 44128.113879004,
  cameraIdToDirection: { EVEN: {}, ODD: {} },
  cameraIdToUpVector: Object.fromEntries(
    Object.keys(CAMERAS_2026).map((id) => [id, UP_VECTOR_2026])
  ),
  interiorOrientationOffsets: Object.fromEntries(
    Object.entries(CAMERAS_2026).map(([id, camera]) => [
      id,
      offsetFromCalibration(camera),
    ])
  ),
};

/** the flights the switch offers, the default first */
export const WUPPERTAL_OBLIQUE_DATASETS: ObliqueDataset[] = [
  WUPPERTAL_OBLIQUE_2024,
  WUPPERTAL_OBLIQUE_2026,
];

/** the config keys that describe the viewer rather than the flight */
const VIEWER_ONLY_KEYS = new Set<string>([
  "datasets",
  "showControl",
  "controlPosition",
  "controlOrder",
  "showHeaderControl",
  "headerControlOrder",
  "storageKey",
  "heightDatum",
  "heightOffset",
]);

/** one flight with the config's fields on top */
const withConfig = (
  preset: ObliqueDataset,
  dataset: Partial<ObliqueDataset>
): ObliqueDataset => ({
  ...preset,
  ...dataset,
  animations: {
    ...preset.animations,
    ...(dataset.animations ?? {}),
  },
  footprintsStyle: {
    ...preset.footprintsStyle,
    ...(dataset.footprintsStyle ?? {}),
  },
  imagePreviewStyle: {
    ...preset.imagePreviewStyle,
    ...(dataset.imagePreviewStyle ?? {}),
  },
});

/** the flights a config offers, each with the config's fields on top */
export const resolveDatasets = (
  config: ObliqueViewerConfig | undefined
): ObliqueDataset[] => {
  const presets = config?.datasets?.length
    ? config.datasets
    : WUPPERTAL_OBLIQUE_DATASETS;
  if (!config) return presets;
  const dataset = Object.fromEntries(
    Object.entries(config).filter(([key]) => !VIEWER_ONLY_KEYS.has(key))
  ) as Partial<ObliqueDataset>;
  return presets.map((preset) => withConfig(preset, dataset));
};
