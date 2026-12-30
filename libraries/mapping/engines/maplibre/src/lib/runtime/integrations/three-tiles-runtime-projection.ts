import * as THREE from "three";

import { MESH_SURFACE_ALBEDO_GLSL } from "../../core/mesh-surface-shader";
import {
  LAB_BUILDING_FRAGMENT_BODY,
  LAB_BUILDING_FRAGMENT_HEADER,
} from "../../core/shared-three-map-style-shaders";
import {
  TILESET_FACE_SHADING_FRAGMENT_GLSL,
  TILESET_FACE_SHADING_FRAGMENT_PARS_GLSL,
  TILESET_FACE_SHADING_WORLD_POSITION_GLSL,
} from "../../core/tileset-face-shading";
import {
  getGazetteerArea,
  labBuildingShaderUniforms,
} from "./shared-three-map-style-material";
import {
  CUTOUT_FRAGMENT_GLSL,
  CUTOUT_FRAGMENT_PARS_GLSL,
} from "./three-tiles-runtime-cutout";
import type {
  ThreeTilesRuntimeServices,
  ThreeTilesRuntimeState,
} from "./three-tiles-runtime-context";

/**
 * Depth tolerance ("x-ray") for an overlay tileset. Screen position stays;
 * only the depth is taken from the point moved `uDepthTolerance` metres along
 * the view ray towards the camera, so a surface that lies less than that far
 * behind other geometry (a window pane inside a mesh facade that bulges a
 * little) still passes the ordinary depth test. The scene is Mercator-scaled,
 * so view-space units are not metres: the model matrix of a tile maps glTF
 * metres into the scene, and the length of its axes gives the conversion. The
 * pulled point keeps at least two metres to the eye so it never crosses the
 * near plane. `polygonOffset` was tried for this and is not metric.
 */
export const DEPTH_TOLERANCE_VERTEX_GLSL = `
if ( uDepthTolerance > 0.0 && gl_Position.w > 0.0 ) {
  float depthTolUnits = ( length( modelViewMatrix[ 0 ].xyz ) + length( modelViewMatrix[ 1 ].xyz ) + length( modelViewMatrix[ 2 ].xyz ) ) / 3.0;
  float depthTolLen = length( mvPosition.xyz );
  float depthTolDist = max( depthTolLen - uDepthTolerance * depthTolUnits, min( depthTolLen, 2.0 * depthTolUnits ) );
  vec4 depthTolClip = projectionMatrix * vec4( mvPosition.xyz * ( depthTolDist / depthTolLen ), 1.0 );
  if ( depthTolClip.w > 0.0 ) gl_Position.z = max( depthTolClip.z / depthTolClip.w, -1.0 ) * gl_Position.w;
}`;

/** projection responsibility of the shared 3D Tiles runtime. */
export function createThreeTilesProjection(
  runtimeState: Pick<
    ThreeTilesRuntimeState,
    | "projectorUniforms"
    | "depthToleranceUniforms"
    | "faceShadingUniforms"
    | "shadowAppearanceUniforms"
    | "cutoutUniforms"
    | "activeProjector"
    | "placementMatrix"
    | "orientationGroup"
    | "identityRotation"
    | "inversePlacementMatrix"
    | "map"
    | "options"
  >
) {
  // LAYER LAB (throwaway branch): tiles standing on the ground (LoD2) carry
  // the lab's Einfärbung and "Gebäude grau" step from their first frame
  const LAB_BUILDING_CACHE_KEY = "|carma-lab-building-v2";
  const patchMaterialForProjection: ThreeTilesRuntimeServices["patchMaterialForProjection"] =
    (material: THREE.Material) => {
      if ((material as { __projPatched?: boolean }).__projPatched) return;
      (material as { __projPatched?: boolean }).__projPatched = true;
      // Read at compile time: a tileset without tolerance keeps its shader as
      // it was. Switching the tolerance on or off recompiles through
      // `needsUpdate`; the key below keeps the two programs apart.
      const depthPull = () =>
        runtimeState.depthToleranceUniforms.uDepthTolerance.value > 0;
      const labBuilding = runtimeState.options.providesTerrain !== true;
      const faceShadingUniforms = runtimeState.faceShadingUniforms;
      material.onBeforeCompile = (shader) => {
        // The tolerance uniform goes in whether or not the shader uses it:
        // three keeps the uniforms of a material's latest compile and does not
        // swap them when it switches back to a program it cached earlier, so
        // a plain compile between two pulled ones would otherwise leave the
        // pulled program without its value. An unused entry is never uploaded.
        Object.assign(
          shader.uniforms,
          runtimeState.projectorUniforms,
          runtimeState.shadowAppearanceUniforms,
          runtimeState.cutoutUniforms,
          runtimeState.depthToleranceUniforms
        );
        if (faceShadingUniforms)
          Object.assign(shader.uniforms, faceShadingUniforms);
        if (runtimeState.map) {
          Object.assign(
            shader.uniforms,
            getGazetteerArea(runtimeState.map).uniforms
          );
        }
        if (labBuilding) Object.assign(shader.uniforms, labBuildingShaderUniforms());
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            "#include <common>\nvarying vec3 vProjWorld;"
          )
          .replace(
            "#include <worldpos_vertex>",
            `#include <worldpos_vertex>\n${
              faceShadingUniforms
                ? TILESET_FACE_SHADING_WORLD_POSITION_GLSL
                : "vProjWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;"
            }`
          );
        if (depthPull()) {
          shader.vertexShader = shader.vertexShader
            .replace(
              "#include <common>",
              "#include <common>\nuniform float uDepthTolerance;"
            )
            .replace(
              "#include <project_vertex>",
              `#include <project_vertex>${DEPTH_TOLERANCE_VERTEX_GLSL}`
            );
        }
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <common>",
            `#include <common>
varying vec3 vProjWorld;
uniform float uProjKind;
uniform float uProjOpacity;
uniform vec3 uProjPos;
uniform float uProjHeading;
uniform mat4 uProjMatrix;
uniform sampler2D tProj;
uniform sampler2D gazetteerAreaTexture;
uniform float gazetteerAreaEnabled;
uniform float gazetteerAreaPixelRatio;
uniform mat4 sceneToGazetteerArea;
uniform vec3 uShadowUniformColor;
uniform float uShadowUniformColorMix;
uniform float uShadowTextureSaturation;
uniform float uShadowTextureBrightness;
uniform bool uShadowTextureColorCorrection;
uniform vec3 uShadowTextureGamma;
uniform vec3 uShadowTextureBlackPoint;
uniform vec3 uShadowTextureWhitePoint;
${CUTOUT_FRAGMENT_PARS_GLSL}
${labBuilding ? LAB_BUILDING_FRAGMENT_HEADER : ""}
${faceShadingUniforms ? TILESET_FACE_SHADING_FRAGMENT_PARS_GLSL : ""}`
          )
          .replace(
            "#include <clipping_planes_fragment>",
            `#include <clipping_planes_fragment>\n${CUTOUT_FRAGMENT_GLSL}`
          )
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>\n${
              faceShadingUniforms ? TILESET_FACE_SHADING_FRAGMENT_GLSL : ""
            }${MESH_SURFACE_ALBEDO_GLSL}`
          )
          .replace(
            "#include <alphamap_fragment>",
            labBuilding
              ? `${LAB_BUILDING_FRAGMENT_BODY}\n#include <alphamap_fragment>`
              : "#include <alphamap_fragment>"
          )
          .replace(
            "#include <dithering_fragment>",
            `#include <dithering_fragment>
if (uProjKind > 0.5 && uProjOpacity > 0.001) {
  vec3 projColor = vec3(0.0);
  float mask = 0.0;
  if (uProjKind < 1.5) {
    vec3 dir = normalize(vProjWorld - uProjPos);
    float theta = atan(dir.x, -dir.z) - uProjHeading;
    float u = fract(theta / 6.28318530718 + 0.5);
    float v = 0.5 - asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265359;
    projColor = texture2D(tProj, vec2(u, v)).rgb;
    mask = 1.0;
  } else {
    vec4 clipPos = uProjMatrix * vec4(vProjWorld, 1.0);
    if (clipPos.w > 0.0) {
      vec2 uv = clipPos.xy / clipPos.w * 0.5 + 0.5;
      if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
        vec4 projSample = texture2D(tProj, uv);
        projColor = projSample.rgb;
        mask = projSample.a;
      }
    }
  }
  gl_FragColor.rgb = mix(gl_FragColor.rgb, projColor, uProjOpacity * mask);
}
// Composite in display colours, after surface shading and catalog colours.
// The mask has a transparent border, so clamped samples outside stay dark.
if (gazetteerAreaEnabled > 0.5) {
  vec2 uv = (sceneToGazetteerArea * vec4(vProjWorld, 1.0)).xy;
  float inside = texture2D(gazetteerAreaTexture, uv).a;
  vec2 dx = 1.5 * gazetteerAreaPixelRatio * dFdx(uv);
  vec2 dy = 1.5 * gazetteerAreaPixelRatio * dFdy(uv);
  float edge = max(
    abs(texture2D(gazetteerAreaTexture, uv + dx).a - texture2D(gazetteerAreaTexture, uv - dx).a),
    abs(texture2D(gazetteerAreaTexture, uv + dy).a - texture2D(gazetteerAreaTexture, uv - dy).a)
  );
  // Sun samples are linear HDR. Compensate for the final AgX display
  // transform to approximate the same 35% dimming and #3388ff outline.
  const bool hdr = ${shader.outputColorSpace === THREE.LinearSRGBColorSpace};
  float outside = hdr ? 0.20 : 0.65;
  vec3 outline = hdr ? vec3(0.0, 0.12, 1.3) : vec3(0.2, 0.533333, 1.0);
  gl_FragColor.rgb *= mix(outside, 1.0, inside);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, outline, edge);
}`
          );
      };
      const projectionKey = `${material.onBeforeCompile.toString()}${
        labBuilding ? LAB_BUILDING_CACHE_KEY : ""
      }${faceShadingUniforms ? "|face-shading" : ""}`;
      material.customProgramCacheKey = () =>
        depthPull() ? `${projectionKey}|depth-tolerance` : projectionKey;
      material.needsUpdate = true;
    };

  const syncProjector: ThreeTilesRuntimeServices["syncProjector"] = () => {
    const projector = runtimeState.activeProjector;
    if (!projector) {
      runtimeState.projectorUniforms.uProjKind.value = 0;
      runtimeState.projectorUniforms.uProjOpacity.value = 0;
      runtimeState.projectorUniforms.tProj.value = null;
      return;
    }
    runtimeState.placementMatrix.compose(
      runtimeState.orientationGroup.position,
      runtimeState.identityRotation,
      runtimeState.orientationGroup.scale
    );
    runtimeState.inversePlacementMatrix
      .copy(runtimeState.placementMatrix)
      .invert();
    runtimeState.projectorUniforms.uProjKind.value =
      projector.kind === "pano" ? 1 : 2;
    runtimeState.projectorUniforms.uProjOpacity.value = projector.opacity;
    runtimeState.projectorUniforms.tProj.value = projector.texture;
    if (projector.kind === "world") {
      runtimeState.projectorUniforms.uProjMatrix.value = projector.viewProj;
      return;
    }
    if (projector.kind === "pano") {
      runtimeState.projectorUniforms.uProjPos.value
        .copy(projector.position)
        .applyMatrix4(runtimeState.placementMatrix);
      runtimeState.projectorUniforms.uProjHeading.value = projector.headingRad;
    } else {
      runtimeState.projectorUniforms.uProjMatrix.value
        .copy(projector.viewProj)
        .multiply(runtimeState.inversePlacementMatrix);
    }
  };

  const setProjector: ThreeTilesRuntimeServices["setProjector"] = (
    projector
  ) => {
    runtimeState.activeProjector = projector;
    syncProjector();
    runtimeState.map?.triggerRepaint();
  };
  return { patchMaterialForProjection, syncProjector, setProjector };
}
