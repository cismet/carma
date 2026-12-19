import {
  DEFAULT_PRECOMPUTED_TEXTURES_URL,
  getSunLightColor,
  IRRADIANCE_TEXTURE_HEIGHT,
  IRRADIANCE_TEXTURE_WIDTH,
  SCATTERING_TEXTURE_DEPTH,
  SCATTERING_TEXTURE_HEIGHT,
  SCATTERING_TEXTURE_WIDTH,
  SkyLightProbe,
  TRANSMITTANCE_TEXTURE_HEIGHT,
  TRANSMITTANCE_TEXTURE_WIDTH,
} from "@takram/three-atmosphere";
import {
  DataTextureLoader,
  Ellipsoid,
  Geodetic,
  parseFloat16Array,
  radians,
} from "@takram/three-geospatial";
import * as THREE from "three";

import { clamp } from "@carma-commons/math";
import { radToDegNumeric } from "@carma-units";

import { getSolarDirectionECEF } from "../core/solar-position";

const FALLBACK_SUN_COLOR = new THREE.Color("#fff2d8");
const MIN_RADIANCE = 1e-8;
const LUT_RETRY_DELAY_MS = 30_000;
const MIN_OBSERVER_ALTITUDE_METERS = -1_000;
const MAX_OBSERVER_ALTITUDE_METERS = 10_000_000;
const MIN_EARTH_CENTER_DISTANCE_METERS = 5_000_000;
const MAX_EARTH_CENTER_DISTANCE_METERS = 8_000_000;
const southScratch = new THREE.Vector3();

export type AtmosphericSunlightSample = Readonly<{
  directionToSun: THREE.Vector3;
  color: THREE.Color;
  relativeIntensity: number;
  radiance: THREE.Color;
  atmosphericTransmittanceReady: boolean;
  atmosphericIrradianceReady: boolean;
  skyIrradianceCoefficients: readonly THREE.Vector3[] | null;
  azimuthDegrees: number;
  elevationDegrees: number;
  skyFrame: AtmosphericSkyFrame;
}>;

export type AtmosphericSkyFrame = Readonly<{
  directionToSunECEF: THREE.Vector3;
  ecefToSceneMatrix: THREE.Matrix4;
  ellipsoidCenterECEF: THREE.Vector3;
}>;

export type AtmosphericSkyReference = Readonly<{
  observer: AtmosphericObserver;
  scenePosition: THREE.Vector3;
  /**
   * Rotation from the observer's east/up/south frame into the scene. The
   * shared scene is a tangent plane at its own origin; an observer elsewhere
   * sits on a tangent plane that is tilted against it by the local-frame fit.
   * Without it the observer frame is taken as the scene frame, which is exact
   * only at the scene origin.
   */
  sceneFromLocal?: THREE.Matrix4;
}>;

export type AtmosphericSkyTextures = Readonly<{
  irradianceTexture: THREE.DataTexture;
  scatteringTexture: THREE.Data3DTexture;
  transmittanceTexture: THREE.DataTexture;
}>;

export type AtmosphericObserver = Readonly<{
  longitude: number;
  latitude: number;
  altitudeMeters: number;
}>;

export type AtmosphericSunlightOptions = Readonly<{
  useTransmittanceLut: boolean;
  useIrradianceLut: boolean;
  /**
   * Share of the atmosphere's colour in the direct sunlight: 1 keeps the
   * physical tint (orange to red with a low sun), 0 turns it into neutral
   * light of the same luminance. Absent means 1.
   */
  sunlightTint?: number;
}>;

// Rec. 709 luminance weights; the radiance is linear, so they apply directly.
const LUMINANCE_R = 0.2126;
const LUMINANCE_G = 0.7152;
const LUMINANCE_B = 0.0722;

/**
 * Moves the direct sunlight of a sample towards neutral light of the same
 * luminance, by `1 - tint`. Brightness (`relativeIntensity`, luminance of the
 * radiance) and the sun's position stay as they are; only the colour fades.
 */
export const tintAtmosphericSunlightSample = (
  sample: AtmosphericSunlightSample,
  tint: number
): AtmosphericSunlightSample => {
  const share = Number.isFinite(tint) ? clamp(tint, 0, 1) : 1;
  if (share === 1) return sample;
  const { r, g, b } = sample.radiance;
  const luminance = LUMINANCE_R * r + LUMINANCE_G * g + LUMINANCE_B * b;
  const radiance = new THREE.Color(luminance, luminance, luminance).lerp(
    sample.radiance,
    share
  );
  const peak = Math.max(radiance.r, radiance.g, radiance.b);
  const color =
    peak > MIN_RADIANCE
      ? radiance.clone().multiplyScalar(1 / peak)
      : sample.color.clone();
  return { ...sample, radiance, color };
};

const isFiniteVector3 = (value: THREE.Vector3) =>
  Number.isFinite(value.x) &&
  Number.isFinite(value.y) &&
  Number.isFinite(value.z);

export const getAtmosphericObserverValidationError = (
  observer: AtmosphericObserver
): string | null => {
  if (
    !Number.isFinite(observer.longitude) ||
    Math.abs(observer.longitude) > 180
  )
    return "longitude must be a finite value in degrees within [-180, 180]";
  if (!Number.isFinite(observer.latitude) || Math.abs(observer.latitude) > 90)
    return "latitude must be a finite value in degrees within [-90, 90]";
  if (
    !Number.isFinite(observer.altitudeMeters) ||
    observer.altitudeMeters < MIN_OBSERVER_ALTITUDE_METERS ||
    observer.altitudeMeters > MAX_OBSERVER_ALTITUDE_METERS
  )
    return `altitudeMeters must be within [${MIN_OBSERVER_ALTITUDE_METERS}, ${MAX_OBSERVER_ALTITUDE_METERS}]`;
  return null;
};

export const getAtmosphericInputValidationError = (
  instant: Date,
  observer: AtmosphericObserver,
  skyReference?: AtmosphericSkyReference
): string | null => {
  if (!Number.isFinite(instant.getTime()))
    return "instant must be a valid Date";
  const observerError = getAtmosphericObserverValidationError(observer);
  if (observerError) return `observer ${observerError}`;
  if (!skyReference) return null;
  const referenceObserverError = getAtmosphericObserverValidationError(
    skyReference.observer
  );
  if (referenceObserverError)
    return `sky reference observer ${referenceObserverError}`;
  if (!isFiniteVector3(skyReference.scenePosition))
    return "sky reference scenePosition must contain finite metre coordinates";
  return null;
};

export const getAtmosphericSkyFrameValidationError = (
  frame: AtmosphericSkyFrame
): string | null => {
  if (!isFiniteVector3(frame.directionToSunECEF))
    return "sun direction contains a non-finite component";
  if (Math.abs(frame.directionToSunECEF.length() - 1) > 1e-6)
    return "sun direction is not normalized";
  if (!frame.ecefToSceneMatrix.elements.every(Number.isFinite))
    return "ECEF-to-scene matrix contains a non-finite component";
  const elements = frame.ecefToSceneMatrix.elements;
  const rows = [
    new THREE.Vector3(elements[0], elements[4], elements[8]),
    new THREE.Vector3(elements[1], elements[5], elements[9]),
    new THREE.Vector3(elements[2], elements[6], elements[10]),
  ];
  if (
    rows.some((row) => Math.abs(row.length() - 1) > 1e-6) ||
    Math.abs(rows[0].dot(rows[1])) > 1e-6 ||
    Math.abs(rows[0].dot(rows[2])) > 1e-6 ||
    Math.abs(rows[1].dot(rows[2])) > 1e-6 ||
    Math.abs(elements[3]) > 1e-12 ||
    Math.abs(elements[7]) > 1e-12 ||
    Math.abs(elements[11]) > 1e-12 ||
    Math.abs(elements[12]) > 1e-12 ||
    Math.abs(elements[13]) > 1e-12 ||
    Math.abs(elements[14]) > 1e-12 ||
    Math.abs(elements[15] - 1) > 1e-12
  )
    return "ECEF-to-scene matrix is not an affine orthonormal rotation";
  const determinant = frame.ecefToSceneMatrix.determinant();
  if (!Number.isFinite(determinant) || Math.abs(determinant - 1) > 1e-6)
    return "ECEF-to-scene matrix is not a proper orthonormal rotation";
  if (!isFiniteVector3(frame.ellipsoidCenterECEF))
    return "ellipsoid center contains a non-finite component";
  const centerDistance = frame.ellipsoidCenterECEF.length();
  if (
    centerDistance < MIN_EARTH_CENTER_DISTANCE_METERS ||
    centerDistance > MAX_EARTH_CENTER_DISTANCE_METERS
  )
    return "ellipsoid center is outside the plausible WGS84 distance range";
  return null;
};

export const getAtmosphericSunlightSampleValidationError = (
  sample: AtmosphericSunlightSample
): string | null => {
  const frameError = getAtmosphericSkyFrameValidationError(sample.skyFrame);
  if (frameError) return frameError;
  if (!isFiniteVector3(sample.directionToSun))
    return "scene sun direction contains a non-finite component";
  if (Math.abs(sample.directionToSun.length() - 1) > 1e-6)
    return "scene sun direction is not normalized";
  if (
    ![sample.color.r, sample.color.g, sample.color.b].every(Number.isFinite) ||
    ![sample.radiance.r, sample.radiance.g, sample.radiance.b].every(
      Number.isFinite
    ) ||
    !Number.isFinite(sample.relativeIntensity) ||
    sample.relativeIntensity < 0 ||
    sample.relativeIntensity > 1 ||
    !Number.isFinite(sample.azimuthDegrees) ||
    !Number.isFinite(sample.elevationDegrees)
  )
    return "sunlight color, intensity, or angles contain invalid values";
  if (
    sample.skyIrradianceCoefficients?.some(
      (coefficient) => !isFiniteVector3(coefficient)
    )
  )
    return "sky irradiance contains a non-finite coefficient";
  return null;
};

const DEFAULT_ATMOSPHERIC_SUNLIGHT_OPTIONS: AtmosphericSunlightOptions = {
  useTransmittanceLut: true,
  useIrradianceLut: true,
};

type ObserverFrame = ReturnType<typeof getObserverFrame>;

const getEcefToSceneMatrix = ({ east, north, up }: ObserverFrame) =>
  new THREE.Matrix4().set(
    east.x,
    east.y,
    east.z,
    0,
    up.x,
    up.y,
    up.z,
    0,
    -north.x,
    -north.y,
    -north.z,
    0,
    0,
    0,
    0,
    1
  );

function getObserverFrame({
  longitude,
  latitude,
  altitudeMeters,
}: AtmosphericObserver) {
  const observerECEF = new Geodetic(
    radians(longitude),
    radians(latitude),
    altitudeMeters
  ).toECEF();
  const east = new THREE.Vector3();
  const north = new THREE.Vector3();
  const up = new THREE.Vector3();
  Ellipsoid.WGS84.getEastNorthUpVectors(observerECEF, east, north, up);
  return { observerECEF, east, north, up };
}

const ecefDirectionToSceneDirectionWithFrame = (
  directionECEF: THREE.Vector3,
  { east, north, up }: ObserverFrame,
  target: THREE.Vector3
): THREE.Vector3 =>
  target
    .set(
      directionECEF.dot(east),
      directionECEF.dot(up),
      -directionECEF.dot(north)
    )
    .normalize();

const buildAtmosphericSkyFrame = (
  sunDirectionECEF: THREE.Vector3,
  observerFrame: ObserverFrame,
  skyReference?: AtmosphericSkyReference
): AtmosphericSkyFrame => {
  const skyReferenceFrame = skyReference
    ? getObserverFrame(skyReference.observer)
    : observerFrame;
  const ecefToSceneMatrix = getEcefToSceneMatrix(skyReferenceFrame);
  if (skyReference?.sceneFromLocal) {
    ecefToSceneMatrix.premultiply(skyReference.sceneFromLocal);
  }
  const sceneToEcefMatrix = ecefToSceneMatrix.clone().invert();
  const ellipsoidCenterECEF = (
    skyReference?.scenePosition ?? new THREE.Vector3()
  )
    .clone()
    .applyMatrix4(sceneToEcefMatrix)
    .sub(skyReferenceFrame.observerECEF);
  return {
    directionToSunECEF: sunDirectionECEF.clone(),
    ecefToSceneMatrix,
    ellipsoidCenterECEF,
  };
};

export const evaluateAtmosphericSkyFrame = (
  instant: Date,
  observer: AtmosphericObserver,
  skyReference?: AtmosphericSkyReference
): AtmosphericSkyFrame =>
  buildAtmosphericSkyFrame(
    new THREE.Vector3(...getSolarDirectionECEF(instant)),
    getObserverFrame(observer),
    skyReference
  );

/** Convert an ECEF direction into the shared scene's E/U/S axes. */
export const ecefDirectionToSceneDirection = (
  directionECEF: THREE.Vector3,
  observer: AtmosphericObserver,
  target = new THREE.Vector3()
): THREE.Vector3 => {
  return ecefDirectionToSceneDirectionWithFrame(
    directionECEF,
    getObserverFrame(observer),
    target
  );
};

const evaluateSkyIrradiance = (
  skyLightProbe: SkyLightProbe | null,
  sunDirectionECEF: THREE.Vector3,
  { observerECEF, east, north, up }: ObserverFrame
): readonly THREE.Vector3[] | null => {
  if (!skyLightProbe?.irradianceTexture) return null;

  // SkyLightProbe maps world positions to ECEF with worldToECEFMatrix and
  // rotates its SH basis back with that matrix's transposed rotation. The
  // columns place the shared local +East/+Up/-North scene axes in ECEF; the
  // translation puts the probe's local origin at the observer.
  skyLightProbe.worldToECEFMatrix
    .makeBasis(east, up, southScratch.copy(north).negate())
    .setPosition(observerECEF);
  skyLightProbe.sunDirection.copy(sunDirectionECEF);
  skyLightProbe.position.set(0, 0, 0);
  skyLightProbe.updateMatrixWorld(true);
  skyLightProbe.update();
  return skyLightProbe.sh.coefficients.map((coefficient) =>
    coefficient.clone()
  );
};

const getSceneAngles = (direction: THREE.Vector3) => {
  const elevationDegrees = radToDegNumeric(
    Math.asin(clamp(direction.y, -1, 1))
  );
  const azimuthDegrees =
    (radToDegNumeric(Math.atan2(direction.x, -direction.z)) + 360) % 360;
  return { azimuthDegrees, elevationDegrees };
};

/**
 * Re-express a sample in another sky reference. The sun is fixed in ECEF: a
 * local-frame refit only turns its scene-space image and the sky's
 * ECEF-to-scene matrix with the frame the tiles mount on. Radiance, colour
 * and sky irradiance describe the sun above the observer and are kept, so no
 * atmosphere is re-evaluated. Decision: engines/maplibre/README.md#local-frame-for-ecef-tilesets-sun-and-sky.
 */
export const rebaseAtmosphericSunlightSample = (
  sample: AtmosphericSunlightSample,
  skyReference: AtmosphericSkyReference
): AtmosphericSunlightSample => {
  const observerFrame = getObserverFrame(skyReference.observer);
  const directionToSun = ecefDirectionToSceneDirectionWithFrame(
    sample.skyFrame.directionToSunECEF,
    observerFrame,
    new THREE.Vector3()
  );
  if (skyReference.sceneFromLocal) {
    directionToSun.transformDirection(skyReference.sceneFromLocal);
  }
  return {
    ...sample,
    directionToSun,
    ...getSceneAngles(directionToSun),
    skyFrame: buildAtmosphericSkyFrame(
      sample.skyFrame.directionToSunECEF,
      observerFrame,
      skyReference
    ),
  };
};

export const evaluateAtmosphericSunlight = (
  instant: Date,
  observer: AtmosphericObserver,
  transmittanceTexture: THREE.DataTexture | null,
  skyLightProbe: SkyLightProbe | null = null,
  skyReference?: AtmosphericSkyReference
): AtmosphericSunlightSample => {
  const observerFrame = getObserverFrame(observer);
  const { observerECEF, up } = observerFrame;
  const sunDirectionECEF = new THREE.Vector3(...getSolarDirectionECEF(instant));
  const directionToSun = ecefDirectionToSceneDirectionWithFrame(
    sunDirectionECEF,
    observerFrame,
    new THREE.Vector3()
  );
  if (skyReference?.sceneFromLocal) {
    directionToSun.transformDirection(skyReference.sceneFromLocal);
  }
  const skyFrame = buildAtmosphericSkyFrame(
    sunDirectionECEF,
    observerFrame,
    skyReference
  );
  const skyIrradianceCoefficients = evaluateSkyIrradiance(
    skyLightProbe,
    sunDirectionECEF,
    observerFrame
  );
  const { azimuthDegrees, elevationDegrees } = getSceneAngles(directionToSun);
  if (!transmittanceTexture) {
    const relativeIntensity = Math.sqrt(clamp(directionToSun.y, 0, 1));
    return {
      directionToSun,
      color: FALLBACK_SUN_COLOR.clone(),
      relativeIntensity,
      radiance: FALLBACK_SUN_COLOR.clone().multiplyScalar(relativeIntensity),
      atmosphericTransmittanceReady: false,
      atmosphericIrradianceReady: skyIrradianceCoefficients !== null,
      skyIrradianceCoefficients,
      azimuthDegrees,
      elevationDegrees,
      skyFrame,
    };
  }

  const radiance = getSunLightColor(
    transmittanceTexture,
    observerECEF,
    sunDirectionECEF,
    new THREE.Color(),
    {
      ellipsoid: Ellipsoid.WGS84,
      correctAltitude: true,
    }
  );
  const zenithRadiance = getSunLightColor(
    transmittanceTexture,
    observerECEF,
    up,
    new THREE.Color(),
    {
      ellipsoid: Ellipsoid.WGS84,
      correctAltitude: true,
    }
  );
  const radiancePeak = Math.max(radiance.r, radiance.g, radiance.b, 0);
  const zenithPeak = Math.max(
    zenithRadiance.r,
    zenithRadiance.g,
    zenithRadiance.b,
    MIN_RADIANCE
  );
  const color =
    radiancePeak > MIN_RADIANCE
      ? radiance.clone().multiplyScalar(1 / radiancePeak)
      : new THREE.Color(0, 0, 0);
  return {
    directionToSun,
    color,
    relativeIntensity: clamp(radiancePeak / zenithPeak, 0, 1),
    radiance,
    atmosphericTransmittanceReady: true,
    atmosphericIrradianceReady: skyIrradianceCoefficients !== null,
    skyIrradianceCoefficients,
    azimuthDegrees,
    elevationDegrees,
    skyFrame,
  };
};

/**
 * Owns Takram's CPU-readable direct-light and sky-irradiance LUTs. Per-time
 * evaluation is synchronous and never reads back the shared MapLibre framebuffer.
 */
export class AtmosphericSunlightEvaluator {
  private transmittanceTexture: THREE.DataTexture | null = null;
  private irradianceTexture: THREE.DataTexture | null = null;
  private scatteringTexture: THREE.Data3DTexture | null = null;
  private readonly skyLightProbe = new SkyLightProbe({
    ellipsoid: Ellipsoid.WGS84,
    correctAltitude: true,
  });
  private transmittanceLoading = false;
  private irradianceLoading = false;
  private scatteringLoading = false;
  private transmittanceRetryAt = 0;
  private irradianceRetryAt = 0;
  private scatteringRetryAt = 0;
  private disposed = false;

  get ready(): boolean {
    return (
      this.transmittanceTexture !== null && this.irradianceTexture !== null
    );
  }

  get skyReady(): boolean {
    return this.skyTextures !== null;
  }

  get skyTextures(): AtmosphericSkyTextures | null {
    if (
      !this.transmittanceTexture ||
      !this.irradianceTexture ||
      !this.scatteringTexture
    ) {
      return null;
    }
    return {
      transmittanceTexture: this.transmittanceTexture,
      irradianceTexture: this.irradianceTexture,
      scatteringTexture: this.scatteringTexture,
    };
  }

  get isSkyLoading(): boolean {
    return (
      this.transmittanceLoading ||
      this.irradianceLoading ||
      this.scatteringLoading
    );
  }

  isLoadingFor(
    options: AtmosphericSunlightOptions = DEFAULT_ATMOSPHERIC_SUNLIGHT_OPTIONS
  ): boolean {
    return (
      (options.useTransmittanceLut && this.transmittanceLoading) ||
      (options.useIrradianceLut && this.irradianceLoading)
    );
  }

  ensure(
    onReady: () => void,
    options: AtmosphericSunlightOptions = DEFAULT_ATMOSPHERIC_SUNLIGHT_OPTIONS
  ): void {
    if (this.disposed) return;
    const notifyWhenSettled = () => {
      if (!this.isLoadingFor(options)) onReady();
    };
    if (options.useTransmittanceLut) {
      this.ensureTransmittance(notifyWhenSettled);
    }
    if (options.useIrradianceLut) this.ensureIrradiance(notifyWhenSettled);
  }

  ensureSky(onReady: () => void): void {
    if (this.disposed || this.skyReady) return;
    let notified = false;
    const notifyWhenSettled = () => {
      if (!notified && !this.isSkyLoading) {
        notified = true;
        onReady();
      }
    };
    this.ensureTransmittance(notifyWhenSettled);
    this.ensureIrradiance(notifyWhenSettled);
    this.ensureScattering(notifyWhenSettled);
  }

  private ensureTransmittance(onReady: () => void): void {
    if (
      this.transmittanceTexture ||
      this.transmittanceLoading ||
      Date.now() < this.transmittanceRetryAt
    ) {
      return;
    }
    this.transmittanceLoading = true;
    new DataTextureLoader(THREE.DataTexture, parseFloat16Array, {
      width: TRANSMITTANCE_TEXTURE_WIDTH,
      height: TRANSMITTANCE_TEXTURE_HEIGHT,
    }).load(
      `${DEFAULT_PRECOMPUTED_TEXTURES_URL}/transmittance.bin`,
      (transmittanceTexture) => {
        this.transmittanceLoading = false;
        if (this.disposed) {
          transmittanceTexture.dispose();
          return;
        }
        this.transmittanceRetryAt = 0;
        this.transmittanceTexture = transmittanceTexture;
        onReady();
      },
      undefined,
      (error: unknown) => {
        this.transmittanceLoading = false;
        if (!this.disposed) {
          this.transmittanceRetryAt = Date.now() + LUT_RETRY_DELAY_MS;
          console.error("[SHADOW] Takram transmittance LUT failed", error);
          onReady();
        }
      }
    );
  }

  private ensureIrradiance(onReady: () => void): void {
    if (
      this.irradianceTexture ||
      this.irradianceLoading ||
      Date.now() < this.irradianceRetryAt
    ) {
      return;
    }
    this.irradianceLoading = true;
    new DataTextureLoader(THREE.DataTexture, parseFloat16Array, {
      width: IRRADIANCE_TEXTURE_WIDTH,
      height: IRRADIANCE_TEXTURE_HEIGHT,
    }).load(
      `${DEFAULT_PRECOMPUTED_TEXTURES_URL}/irradiance.bin`,
      (irradianceTexture) => {
        this.irradianceLoading = false;
        if (this.disposed) {
          irradianceTexture.dispose();
          return;
        }
        this.irradianceRetryAt = 0;
        this.irradianceTexture = irradianceTexture;
        this.skyLightProbe.irradianceTexture = irradianceTexture;
        onReady();
      },
      undefined,
      (error: unknown) => {
        this.irradianceLoading = false;
        if (!this.disposed) {
          this.irradianceRetryAt = Date.now() + LUT_RETRY_DELAY_MS;
          console.error("[SHADOW] Takram irradiance LUT failed", error);
          onReady();
        }
      }
    );
  }

  private ensureScattering(onReady: () => void): void {
    if (
      this.scatteringTexture ||
      this.scatteringLoading ||
      Date.now() < this.scatteringRetryAt
    ) {
      return;
    }
    this.scatteringLoading = true;
    new DataTextureLoader(THREE.Data3DTexture, parseFloat16Array, {
      width: SCATTERING_TEXTURE_WIDTH,
      height: SCATTERING_TEXTURE_HEIGHT,
      depth: SCATTERING_TEXTURE_DEPTH,
    }).load(
      `${DEFAULT_PRECOMPUTED_TEXTURES_URL}/scattering.bin`,
      (scatteringTexture) => {
        this.scatteringLoading = false;
        if (this.disposed) {
          scatteringTexture.dispose();
          return;
        }
        this.scatteringRetryAt = 0;
        this.scatteringTexture = scatteringTexture;
        onReady();
      },
      undefined,
      (error: unknown) => {
        this.scatteringLoading = false;
        if (!this.disposed) {
          this.scatteringRetryAt = Date.now() + LUT_RETRY_DELAY_MS;
          console.error("[SHADOW] Takram scattering LUT failed", error);
          onReady();
        }
      }
    );
  }

  evaluate(
    instant: Date,
    observer: AtmosphericObserver,
    options: AtmosphericSunlightOptions = DEFAULT_ATMOSPHERIC_SUNLIGHT_OPTIONS,
    skyReference?: AtmosphericSkyReference
  ): AtmosphericSunlightSample {
    return tintAtmosphericSunlightSample(
      evaluateAtmosphericSunlight(
        instant,
        observer,
        options.useTransmittanceLut ? this.transmittanceTexture : null,
        options.useIrradianceLut ? this.skyLightProbe : null,
        skyReference
      ),
      options.sunlightTint ?? 1
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.transmittanceLoading = false;
    this.irradianceLoading = false;
    this.scatteringLoading = false;
    this.transmittanceRetryAt = 0;
    this.irradianceRetryAt = 0;
    this.scatteringRetryAt = 0;
    this.transmittanceTexture?.dispose();
    this.irradianceTexture?.dispose();
    this.scatteringTexture?.dispose();
    this.transmittanceTexture = null;
    this.irradianceTexture = null;
    this.scatteringTexture = null;
    this.skyLightProbe.irradianceTexture = null;
    this.skyLightProbe.sh.zero();
  }
}
