import {
  getAltitudeCorrectionOffset,
  SkyMaterial,
} from "@takram/three-atmosphere";
import * as THREE from "three";

import type {
  AtmosphericSkyFrame,
  AtmosphericSkyTextures,
} from "./atmospheric-sunlight";
import { getAtmosphericSkyFrameValidationError } from "./atmospheric-sunlight";

export const ATMOSPHERIC_SKY_NAME = "shadow-simulation-atmospheric-sky";
export const ATMOSPHERIC_DISPLAY_EXPOSURE = 2;
/** Draw the sky before every other scene object. */
export const ATMOSPHERIC_SKY_RENDER_ORDER = -100;

const OUTPUT_ENCODING_UNIFORM = "carmaOutputToSrgb";
const DISPLAY_EXPOSURE_UNIFORM = "carmaDisplayExposure";
const cameraPositionECEFScratch = new THREE.Vector3();
const worldToEcefOffsetScratch = new THREE.Vector3();

class ObserverPositionSkyMaterial extends SkyMaterial {
  readonly observerScenePosition = new THREE.Vector3();
  hasObserverScenePosition = false;
  viewCamera: THREE.Camera | null = null;

  override copyCameraSettings(camera: THREE.Camera): void {
    super.copyCameraSettings(camera);
    if (!this.hasObserverScenePosition) return;

    const uniforms = this.uniforms;
    uniforms.cameraPosition.value.copy(this.observerScenePosition);
    if (!this.correctAltitude) return;

    const cameraPositionECEF = cameraPositionECEFScratch
      .copy(this.observerScenePosition)
      .applyMatrix4(uniforms.worldToECEFMatrix.value);
    getAltitudeCorrectionOffset(
      cameraPositionECEF,
      this.atmosphere.bottomRadius,
      this.ellipsoid,
      uniforms.altitudeCorrection.value
    );
  }

  override onBeforeRender(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    geometry: THREE.BufferGeometry,
    object: THREE.Object3D,
    group: THREE.Group
  ): void {
    super.onBeforeRender(
      renderer,
      scene,
      this.viewCamera ?? camera,
      geometry,
      object,
      group
    );
  }
}

const addDisplayTransform = (material: SkyMaterial) => {
  material.uniforms.toneMappingExposure = new THREE.Uniform(1);
  material.uniforms[OUTPUT_ENCODING_UNIFORM] = new THREE.Uniform(false);
  material.uniforms[DISPLAY_EXPOSURE_UNIFORM] = new THREE.Uniform(
    ATMOSPHERIC_DISPLAY_EXPOSURE
  );
  material.fragmentShader = material.fragmentShader
    .replace(
      "precision highp sampler3D;",
      `precision highp sampler3D;

uniform bool ${OUTPUT_ENCODING_UNIFORM};
uniform float ${DISPLAY_EXPOSURE_UNIFORM};
#include <tonemapping_pars_fragment>

vec4 carmaLinearToSrgb(vec4 value) {
  return vec4(
    mix(
      pow(value.rgb, vec3(0.41666)) * 1.055 - vec3(0.055),
      value.rgb * 12.92,
      vec3(lessThanEqual(value.rgb, vec3(0.0031308)))
    ),
    value.a
  );
}`
    )
    .replace(
      "vec3 rayDirection = normalize(vRayDirection);",
      `vec3 rayDirection = normalize(vRayDirection);

  // The actual ground is rendered by streamed Three geometry. Do not let the
  // atmosphere shader add a second ellipsoid/zero-ground backdrop below it.
  // Rays that would hit that synthetic ground sample the tangent atmosphere
  // instead, so missing terrain reveals sky rather than a dark plane.
  if (RayIntersectsGround(
    ATMOSPHERE,
    length(cameraPosition),
    dot(cameraPosition, rayDirection) / length(cameraPosition)
  )) {
    vec3 localUp = normalize(cameraPosition);
    float radius = max(length(cameraPosition), ATMOSPHERE.bottom_radius);
    float tangentMu = -sqrt(max(
      0.0,
      1.0 - ATMOSPHERE.bottom_radius * ATMOSPHERE.bottom_radius / (radius * radius)
    )) + 1e-5;
    vec3 tangent = rayDirection - localUp * dot(rayDirection, localUp);
    if (dot(tangent, tangent) < 1e-8) {
      tangent = normalize(cross(localUp, vec3(1.0, 0.0, 0.0)));
      if (dot(tangent, tangent) < 1e-8) {
        tangent = normalize(cross(localUp, vec3(0.0, 0.0, 1.0)));
      }
    } else {
      tangent = normalize(tangent);
    }
    rayDirection = normalize(
      tangent * sqrt(max(0.0, 1.0 - tangentMu * tangentMu)) +
      localUp * tangentMu
    );
  }`
    )
    .replace(
      "outputColor.a = 1.0;",
      `outputColor.rgb *= ${DISPLAY_EXPOSURE_UNIFORM};
  outputColor.a = 1.0;
  if (${OUTPUT_ENCODING_UNIFORM}) {
    // SkyMaterial is raw GLSL: match terrain's AgX on the display target.
    // Offscreen samples stay linear HDR until the shared final composite.
    outputColor.rgb = AgXToneMapping(outputColor.rgb);
    outputColor = carmaLinearToSrgb(outputColor);
  }`
    );
};

export type AtmosphericSky = Readonly<{
  mesh: THREE.Mesh<THREE.BufferGeometry, SkyMaterial>;
  update: (
    frame: AtmosphericSkyFrame,
    textures: AtmosphericSkyTextures | null
  ) => boolean;
  updateViewCamera: (camera: THREE.Camera) => void;
  updateObserverScenePosition: (position: THREE.Vector3) => void;
  updateGroundAlbedo: (color: THREE.Color) => void;
  /**
   * Held: the sky stays out of the picture whatever its updates say. It is a
   * full-screen pass, so it would cover the map until the shadow ground that
   * belongs in front of it is shown.
   */
  setHeld: (held: boolean) => void;
  dispose: () => void;
}>;

export const buildAtmosphericSky = (
  groundAlbedo: THREE.Color
): AtmosphericSky => {
  const material = new ObserverPositionSkyMaterial({
    groundAlbedo,
    moon: false,
    side: THREE.DoubleSide,
    sun: true,
  });
  addDisplayTransform(material);
  material.depthTest = false;
  material.depthWrite = false;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = ATMOSPHERIC_SKY_NAME;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = ATMOSPHERIC_SKY_RENDER_ORDER;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.onBeforeRender = (renderer) => {
    material.uniforms.toneMappingExposure.value = renderer.toneMappingExposure;
    material.uniforms[OUTPUT_ENCODING_UNIFORM].value =
      renderer.getRenderTarget() === null;
  };
  let held = false;
  let shown = false;
  const show = (visible: boolean) => {
    shown = visible;
    mesh.visible = visible && !held;
  };

  return {
    mesh,
    update(frame, textures) {
      if (!textures) {
        show(false);
        return false;
      }
      if (getAtmosphericSkyFrameValidationError(frame)) return false;
      show(true);
      material.irradianceTexture = textures.irradianceTexture;
      material.scatteringTexture = textures.scatteringTexture;
      material.transmittanceTexture = textures.transmittanceTexture;
      material.sunDirection.copy(frame.directionToSunECEF);
      // worldToECEF(p) = ecefToScene⁻¹ · p − ellipsoidCenter; the frame
      // matrix is a validated pure rotation, so its inverse is exact.
      material.worldToECEFMatrix
        .copy(frame.ecefToSceneMatrix)
        .invert()
        .setPosition(
          worldToEcefOffsetScratch.copy(frame.ellipsoidCenterECEF).negate()
        );
      return true;
    },
    updateViewCamera(camera) {
      material.viewCamera = camera;
    },
    updateObserverScenePosition(position) {
      material.observerScenePosition.copy(position);
      material.hasObserverScenePosition = true;
    },
    updateGroundAlbedo(color) {
      material.groundAlbedo.copy(color);
    },
    setHeld(nextHeld) {
      held = nextHeld;
      show(shown);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
