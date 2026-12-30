import type { Map as MaplibreMap } from "maplibre-gl";
import * as THREE from "three";
import type {
  MapStyleProjectionUniforms,
  MapStyleProjectionBlend,
} from "../../core/shared-three-scene-types";
import {
  MAP_STYLE_PROJECTION_VERTEX_HEADER,
  MAP_STYLE_PROJECTION_VERTEX_BODY,
  MAP_STYLE_PROJECTION_FRAGMENT_HEADER,
  MAP_STYLE_PROJECTION_FRAGMENT_OUTPUT,
  MAP_STYLE_PROJECTION_FRAGMENT_BODY,
} from "../../core/shared-three-map-style-shaders";

type MapStyleProjectionMaterialState = {
  uniforms: MapStyleProjectionUniforms;
  blend: MapStyleProjectionBlend;
};

const MAP_STYLE_PROJECTION_STATE = "carmaMapStyleProjectionState";
const MAP_STYLE_PROJECTION_SHADER_KEY = "|carma-map-style-projection-v5-lab33";

// LAYER LAB (throwaway branch): one uniform set shared by every projected
// material, so the lab panel changes the drape live (globalThis.__carmaLabDrape)
const LAB_DRAPE_UNIFORMS = {
  // 0: the label coverage curve 1.5 ships; layer colours (fullColour) use
  // the layer's own opacity either way
  coverageLinear: { value: 0 },
  // 2 m and 0.005 of the distance along the view ray: as 1.5 ships
  groundTolerance: { value: 2 },
  groundDistanceFactor: { value: 0.005 },
  // 1: the height counts metres straight up at any tilt, 0: along the view ray
  vertical: { value: 0 },
  // eye in scene space, refreshed each frame by updateLabDrapeEye
  eye: { value: new THREE.Vector3() },
  // scene up: the scene is turned +90 deg about X before MapLibre's z-up world
  up: { value: new THREE.Vector3(0, 1, 0) },
  // 1: tab 'Ebenenfarbe', layer colour on the whole mesh at full strength
  fullColour: { value: 0 },
  // 0: flat layer colour, 1: photo light and shadow fully kept
  fullColourShading: { value: 0.5 },
  // 1: grey photo under the painted areas before the colour goes on
  fullColourMono: { value: 0 },
  // 1: paint why the footprint lookup failed (lab debug)
  footDebug: { value: 0 },
  // top-down picture of the catalog layers (tab 'Ebenenfarbe'), drawn by a
  // hidden north-up MapLibre map; reaches past the screen edges
  footTexture: { value: null as THREE.Texture | null },
  footEnabled: { value: 0 },
  // scene position to picture uv, refreshed each frame
  sceneToFoot: { value: new THREE.Matrix4() },
  // coarse picture of the same layers out to the far view, for surfaces
  // beyond the near picture (LoD2 since 18.12., the mesh since 30.12.)
  footFarTexture: { value: null as THREE.Texture | null },
  footFarEnabled: { value: 0 },
  sceneToFootFar: { value: new THREE.Matrix4() },
  // finer picture of the ground right in front of the viewer, for LoD2
  // buildings (the mesh takes its near picture for that)
  footFrontTexture: { value: null as THREE.Texture | null },
  footFrontEnabled: { value: 0 },
  sceneToFootFront: { value: new THREE.Matrix4() },
  // 1: tab 'Glaskörper', the mesh inside the glass bodies turns grey
  glassGrey: { value: 0 },
  // grey = photo brightness times this
  glassGreyBrightness: { value: 1 },
  // top-down mask of the glass bodies' footprints (alpha 1 inside)
  glassTexture: { value: null as THREE.Texture | null },
  glassEnabled: { value: 0 },
  sceneToGlass: { value: new THREE.Matrix4() },
};

type LabPictureUniforms = {
  texture: { value: THREE.Texture | null };
  enabled: { value: number };
  sceneToPicture: { value: THREE.Matrix4 };
};

/**
 * LAYER LAB: one top-down picture the mesh reads at its own map position
 * (the catalog layers' colours). `publish` takes a
 * new canvas with the mercator box it shows, north up (canvas top = smaller
 * mercator y); `update` refreshes scene position to picture uv each frame.
 */
const createLabPictureSlot = ({
  texture: textureUniform,
  enabled,
  sceneToPicture,
}: LabPictureUniforms) => {
  // mercator extent of the published picture (minX, minY, maxX, maxY)
  const extent = new THREE.Vector4();
  const mercatorToPicture = new THREE.Matrix4();
  let canvasSize = "";
  return {
    publish(canvas: HTMLCanvasElement, box: [number, number, number, number]) {
      const size = `${canvas.width}x${canvas.height}`;
      let texture = textureUniform.value;
      if (!texture || canvasSize !== size) {
        texture?.dispose();
        texture = new THREE.CanvasTexture(canvas);
        // MapLibre's canvas holds premultiplied colour, like the screen capture
        texture.premultiplyAlpha = true;
        texture.colorSpace = THREE.NoColorSpace;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = 8;
        textureUniform.value = texture;
        canvasSize = size;
      }
      texture.needsUpdate = true;
      extent.set(...box);
    },
    clear() {
      textureUniform.value?.dispose();
      textureUniform.value = null;
      enabled.value = 0;
      canvasSize = "";
    },
    /** null (globe) or no picture switches the picture off */
    update(localFromScene: THREE.Matrix4 | null) {
      if (!localFromScene || !textureUniform.value) {
        enabled.value = 0;
        return;
      }
      const [minX, minY, maxX, maxY] = extent.toArray();
      const width = maxX - minX;
      const height = maxY - minY;
      if (!(width > 0 && height > 0)) {
        enabled.value = 0;
        return;
      }
      // u = (x - minX) / width, v = (maxY - y) / height (texture flipY: v = 1
      // at the canvas top, which is north)
      // prettier-ignore
      mercatorToPicture.set(
        1 / width, 0, 0, -minX / width,
        0, -1 / height, 0, maxY / height,
        0, 0, 1, 0,
        0, 0, 0, 1
      );
      sceneToPicture.value.copy(mercatorToPicture).multiply(localFromScene);
      enabled.value = 1;
    },
  };
};

// Keep each map's search result separate, even when several share a page.
// Compiled materials keep these uniform objects across selection changes.
const createGazetteerArea = () => {
  const uniforms = {
    gazetteerAreaTexture: { value: null as THREE.Texture | null },
    gazetteerAreaEnabled: { value: 0 },
    gazetteerAreaPixelRatio: { value: 1 },
    sceneToGazetteerArea: { value: new THREE.Matrix4() },
  };
  const slot = createLabPictureSlot({
    texture: uniforms.gazetteerAreaTexture,
    enabled: uniforms.gazetteerAreaEnabled,
    sceneToPicture: uniforms.sceneToGazetteerArea,
  });
  return { uniforms, ...slot };
};

const gazetteerAreas = new WeakMap<
  MaplibreMap,
  ReturnType<typeof createGazetteerArea>
>();

export const getGazetteerArea = (map: MaplibreMap) => {
  let area = gazetteerAreas.get(map);
  if (!area) {
    area = createGazetteerArea();
    gazetteerAreas.set(map, area);
  }
  return area;
};

// Include the mask in cached sun frames even if the camera never moves.
export const gazetteerAreaRevision = (map: MaplibreMap): string[] => {
  const texture = gazetteerAreas.get(map)?.uniforms.gazetteerAreaTexture.value;
  return texture ? [`gazetteer:${texture.id}:${texture.version}`] : [];
};

const labFootSlot = createLabPictureSlot({
  texture: LAB_DRAPE_UNIFORMS.footTexture,
  enabled: LAB_DRAPE_UNIFORMS.footEnabled,
  sceneToPicture: LAB_DRAPE_UNIFORMS.sceneToFoot,
});

(
  globalThis as {
    __carmaLabFootprint?: {
      publish: typeof labFootSlot.publish;
      clear: typeof labFootSlot.clear;
    };
  }
).__carmaLabFootprint = {
  publish: labFootSlot.publish,
  clear: labFootSlot.clear,
};

// LAYER LAB: the far picture
const labFootFarSlot = createLabPictureSlot({
  texture: LAB_DRAPE_UNIFORMS.footFarTexture,
  enabled: LAB_DRAPE_UNIFORMS.footFarEnabled,
  sceneToPicture: LAB_DRAPE_UNIFORMS.sceneToFootFar,
});

(
  globalThis as {
    __carmaLabFootprintFar?: {
      publish: typeof labFootFarSlot.publish;
      clear: typeof labFootFarSlot.clear;
    };
  }
).__carmaLabFootprintFar = {
  publish: labFootFarSlot.publish,
  clear: labFootFarSlot.clear,
};

// LAYER LAB: the foreground picture for LoD2 buildings
const labFootFrontSlot = createLabPictureSlot({
  texture: LAB_DRAPE_UNIFORMS.footFrontTexture,
  enabled: LAB_DRAPE_UNIFORMS.footFrontEnabled,
  sceneToPicture: LAB_DRAPE_UNIFORMS.sceneToFootFront,
});

(
  globalThis as {
    __carmaLabFootprintFront?: {
      publish: typeof labFootFrontSlot.publish;
      clear: typeof labFootFrontSlot.clear;
    };
  }
).__carmaLabFootprintFront = {
  publish: labFootFrontSlot.publish,
  clear: labFootFrontSlot.clear,
};

// LAYER LAB: the glass tab's footprint mask; publish always hands the same
// canvas (the slot keeps the texture while the size stays)
const labGlassSlot = createLabPictureSlot({
  texture: LAB_DRAPE_UNIFORMS.glassTexture,
  enabled: LAB_DRAPE_UNIFORMS.glassEnabled,
  sceneToPicture: LAB_DRAPE_UNIFORMS.sceneToGlass,
});

(
  globalThis as {
    __carmaLabGlassMask?: {
      publish: typeof labGlassSlot.publish;
      clear: typeof labGlassSlot.clear;
    };
  }
).__carmaLabGlassMask = {
  publish: labGlassSlot.publish,
  clear: labGlassSlot.clear,
};

/**
 * LAYER LAB: scene position to picture uv for this frame. `localFromScene`
 * maps the scene to MapLibre's mercator coordinates; null (globe) or no
 * picture switches the pictures off.
 */
export const updateLabFootprintMatrix = (
  map: MaplibreMap,
  localFromScene: THREE.Matrix4 | null
): void => {
  labFootSlot.update(localFromScene);
  labFootFarSlot.update(localFromScene);
  labFootFrontSlot.update(localFromScene);
  labGlassSlot.update(localFromScene);
  const area = gazetteerAreas.get(map);
  if (area) {
    area.update(localFromScene);
    if (area.uniforms.gazetteerAreaEnabled.value) {
      area.uniforms.gazetteerAreaPixelRatio.value = map.getPixelRatio();
    }
  }
};

/**
 * LAYER LAB: the uniforms of LAB_BUILDING_FRAGMENT_HEADER, shared objects so
 * the lab tabs act live on every LoD2 tile
 */
export const labBuildingShaderUniforms = (): Record<string, { value: unknown }> => ({
  carmaLabBFullColour: LAB_DRAPE_UNIFORMS.fullColour,
  carmaLabBFullColourShading: LAB_DRAPE_UNIFORMS.fullColourShading,
  carmaLabBFullColourMono: LAB_DRAPE_UNIFORMS.fullColourMono,
  carmaLabBFootTexture: LAB_DRAPE_UNIFORMS.footTexture,
  carmaLabBFootEnabled: LAB_DRAPE_UNIFORMS.footEnabled,
  carmaLabBSceneToFoot: LAB_DRAPE_UNIFORMS.sceneToFoot,
  carmaLabBFootFarTexture: LAB_DRAPE_UNIFORMS.footFarTexture,
  carmaLabBFootFarEnabled: LAB_DRAPE_UNIFORMS.footFarEnabled,
  carmaLabBSceneToFootFar: LAB_DRAPE_UNIFORMS.sceneToFootFar,
  carmaLabBFootFrontTexture: LAB_DRAPE_UNIFORMS.footFrontTexture,
  carmaLabBFootFrontEnabled: LAB_DRAPE_UNIFORMS.footFrontEnabled,
  carmaLabBSceneToFootFront: LAB_DRAPE_UNIFORMS.sceneToFootFront,
  carmaLabBGlassGrey: LAB_DRAPE_UNIFORMS.glassGrey,
  carmaLabBGlassGreyBrightness: LAB_DRAPE_UNIFORMS.glassGreyBrightness,
  carmaLabBGlassTexture: LAB_DRAPE_UNIFORMS.glassTexture,
  carmaLabBGlassEnabled: LAB_DRAPE_UNIFORMS.glassEnabled,
  carmaLabBSceneToGlass: LAB_DRAPE_UNIFORMS.sceneToGlass,
});
const labEyeHomogeneous = new THREE.Vector4();
const labClipToScene = new THREE.Matrix4();

/**
 * LAYER LAB: the eye in scene space from the scene-to-clip matrix. Any
 * perspective matrix sends the eye to clip ( 0, 0, c, 0 ), so the inverse of
 * ( 0, 0, 1, 0 ) is the eye up to scale.
 */
export const updateLabDrapeEye = (sceneToClip: THREE.Matrix4): void => {
  labClipToScene.copy(sceneToClip).invert();
  labEyeHomogeneous.set(0, 0, 1, 0).applyMatrix4(labClipToScene);
  if (Math.abs(labEyeHomogeneous.w) < 1e-12) return;
  LAB_DRAPE_UNIFORMS.eye.value.set(
    labEyeHomogeneous.x / labEyeHomogeneous.w,
    labEyeHomogeneous.y / labEyeHomogeneous.w,
    labEyeHomogeneous.z / labEyeHomogeneous.w
  );
};
(globalThis as { __carmaLabDrape?: typeof LAB_DRAPE_UNIFORMS }).__carmaLabDrape =
  LAB_DRAPE_UNIFORMS;
const MAP_STYLE_PROJECTION_OVERLAY_DEFINE = "CARMA_MAP_STYLE_OVERLAY";

const applyMapStyleProjectionBlend = (
  material: THREE.Material,
  blend: MapStyleProjectionBlend
): void => {
  const defines = (material.defines ??= {});
  if (blend === "overlay") {
    defines[MAP_STYLE_PROJECTION_OVERLAY_DEFINE] = "";
  } else {
    delete defines[MAP_STYLE_PROJECTION_OVERLAY_DEFINE];
  }
};

export const configureMapStyleProjectedMaterial = (
  material: THREE.Material,
  uniforms: MapStyleProjectionUniforms,
  blend: MapStyleProjectionBlend = "replace"
): void => {
  const userData = material.userData as Record<string, unknown>;
  const existing = userData[MAP_STYLE_PROJECTION_STATE] as
    | MapStyleProjectionMaterialState
    | undefined;
  if (existing) {
    if (existing.uniforms !== uniforms) {
      existing.uniforms = uniforms;
      material.needsUpdate = true;
    }
    if (existing.blend !== blend) {
      existing.blend = blend;
      applyMapStyleProjectionBlend(material, blend);
      material.needsUpdate = true;
    }
    return;
  }

  const state: MapStyleProjectionMaterialState = { uniforms, blend };
  userData[MAP_STYLE_PROJECTION_STATE] = state;
  applyMapStyleProjectionBlend(material, blend);
  const previousOnBeforeCompile = material.onBeforeCompile.bind(material);
  const previousProgramCacheKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    previousOnBeforeCompile(shader, renderer);
    shader.uniforms["carmaMapStyleTexture"] = state.uniforms.texture;
    shader.uniforms["carmaMapStyleSceneToClip"] = state.uniforms.sceneToClip;
    shader.uniforms["carmaMapStyleEnabled"] = state.uniforms.enabled;
    shader.uniforms["carmaMapStyleDepthTexture"] = state.uniforms.depthTexture;
    shader.uniforms["carmaMapStyleDepthEnabled"] = state.uniforms.depthEnabled;
    shader.uniforms["carmaMapStyleDepthNearFar"] = state.uniforms.depthNearFar;
    shader.uniforms["carmaMapStyleTexelSize"] = state.uniforms.texelSize;
    shader.uniforms["carmaLabCoverageLinear"] =
      LAB_DRAPE_UNIFORMS.coverageLinear;
    shader.uniforms["carmaLabGroundTolerance"] =
      LAB_DRAPE_UNIFORMS.groundTolerance;
    shader.uniforms["carmaLabGroundDistanceFactor"] =
      LAB_DRAPE_UNIFORMS.groundDistanceFactor;
    shader.uniforms["carmaLabVertical"] = LAB_DRAPE_UNIFORMS.vertical;
    shader.uniforms["carmaLabEye"] = LAB_DRAPE_UNIFORMS.eye;
    shader.uniforms["carmaLabUp"] = LAB_DRAPE_UNIFORMS.up;
    shader.uniforms["carmaLabFullColour"] = LAB_DRAPE_UNIFORMS.fullColour;
    shader.uniforms["carmaLabFullColourShading"] =
      LAB_DRAPE_UNIFORMS.fullColourShading;
    shader.uniforms["carmaLabFullColourMono"] =
      LAB_DRAPE_UNIFORMS.fullColourMono;
    shader.uniforms["carmaLabFootDebug"] = LAB_DRAPE_UNIFORMS.footDebug;
    shader.uniforms["carmaLabFootTexture"] = LAB_DRAPE_UNIFORMS.footTexture;
    shader.uniforms["carmaLabFootEnabled"] = LAB_DRAPE_UNIFORMS.footEnabled;
    shader.uniforms["carmaLabSceneToFoot"] = LAB_DRAPE_UNIFORMS.sceneToFoot;
    shader.uniforms["carmaLabFootFarTexture"] =
      LAB_DRAPE_UNIFORMS.footFarTexture;
    shader.uniforms["carmaLabFootFarEnabled"] =
      LAB_DRAPE_UNIFORMS.footFarEnabled;
    shader.uniforms["carmaLabSceneToFootFar"] =
      LAB_DRAPE_UNIFORMS.sceneToFootFar;
    shader.uniforms["carmaLabGlassGrey"] = LAB_DRAPE_UNIFORMS.glassGrey;
    shader.uniforms["carmaLabGlassGreyBrightness"] =
      LAB_DRAPE_UNIFORMS.glassGreyBrightness;
    shader.uniforms["carmaLabGlassTexture"] = LAB_DRAPE_UNIFORMS.glassTexture;
    shader.uniforms["carmaLabGlassEnabled"] = LAB_DRAPE_UNIFORMS.glassEnabled;
    shader.uniforms["carmaLabSceneToGlass"] = LAB_DRAPE_UNIFORMS.sceneToGlass;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>${MAP_STYLE_PROJECTION_VERTEX_HEADER}`
      )
      .replace("#include <project_vertex>", MAP_STYLE_PROJECTION_VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>${MAP_STYLE_PROJECTION_FRAGMENT_HEADER}`
      )
      .replace("#include <map_fragment>", MAP_STYLE_PROJECTION_FRAGMENT_BODY)
      .replace(
        "#include <opaque_fragment>",
        MAP_STYLE_PROJECTION_FRAGMENT_OUTPUT
      );
  };
  material.customProgramCacheKey = () =>
    `${previousProgramCacheKey()}${MAP_STYLE_PROJECTION_SHADER_KEY}|${
      state.blend
    }`;
  material.needsUpdate = true;
};
