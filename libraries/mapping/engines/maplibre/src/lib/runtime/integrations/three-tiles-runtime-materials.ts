import * as THREE from "three";

import { clamp } from "@carma-commons/math";

import { TILESET_FACE_SHADING_DEFAULT_STRENGTH } from "../../core/tileset-face-shading";
import { hasDeferredGltfMaterials } from "./gltf-deferred-materials";
import {
  getTileShadowRole,
  setTileShadowMaterialReceiver,
} from "./three-tiles-shadow-role";
import { createCutoutDepthMaterial } from "./three-tiles-runtime-cutout";
import type {
  ThreeTilesRuntimeServices,
  ThreeTilesRuntimeState,
} from "./three-tiles-runtime-context";
import type {
  ClayMaterialState,
  LitTextureMaterialState,
} from "./three-tiles-runtime-types";
import {
  TILE_DEPTH_PREPASS_FLAG,
  TILE_HIGHLIGHT_FLAG,
  TILE_OUTLINE_FLAG,
} from "./three-tiles-runtime-vendor";

/** Clay of a baked-lighting tileset under the sun: plain white, lit. */
const BAKED_LIGHTING_CLAY_COLOR = new THREE.Color(0xffffff);

/** Owns per-material substitutions, restoration, and render flags. */
export function createThreeTilesMaterialManagement(
  runtimeState: Pick<
    ThreeTilesRuntimeState,
    | "shadowSimulationStyle"
    | "shadowClayColor"
    | "clayColor"
    | "clayRoughness"
    | "clayMetalness"
    | "clayMaterialStates"
    | "originalShadowSides"
    | "originalRenderSides"
    | "litTextureMaterialStates"
    | "separatedSurfaceRenderSides"
    | "whiteShading"
    | "shadowAppearanceUniforms"
    | "options"
    | "outlineVisible"
    | "opacity"
    | "wireframe"
    | "materialRevision"
    | "cutoutUniforms"
    | "cutoutTiles"
    | "faceShadingUniforms"
  >,
  dependencies: Pick<
    ThreeTilesRuntimeServices,
    | "resolveRenderSide"
    | "asMaterialArray"
    | "normalizeSeparatedBuildingSurfaces"
    | "patchMaterialForProjection"
  >
) {
  // Baked light and shade give way to the real sun while shadows are on.
  const usesBakedLightingClay = () =>
    runtimeState.options.bakedLighting === true &&
    runtimeState.shadowSimulationStyle !== null &&
    !runtimeState.whiteShading;
  const buildClayMaterial: ThreeTilesRuntimeServices["buildClayMaterial"] = (
    source: THREE.Material
  ) => {
    const material = new THREE.MeshStandardMaterial({
      color:
        runtimeState.options.shadowBuildingStyle &&
        runtimeState.shadowSimulationStyle?.uniformColor
          ? runtimeState.shadowClayColor
          : usesBakedLightingClay()
          ? BAKED_LIGHTING_CLAY_COLOR
          : runtimeState.clayColor,
      roughness: runtimeState.clayRoughness,
      metalness: runtimeState.clayMetalness,
      // Keep the visible shell outside-facing. The shadow pass uses the side
      // appropriate for a closed building solid or an open terrain surface.
      side: dependencies.resolveRenderSide(source),
      opacity: source.opacity,
      transparent: source.transparent,
      depthTest: true,
      depthWrite: source.depthWrite,
      alphaTest: source.alphaTest,
    });
    material.shadowSide = THREE.DoubleSide;
    material.name = source.name ? `${source.name} · clay` : "tileset-clay";
    return material;
  };

  const buildLitTextureMaterial: ThreeTilesRuntimeServices["buildLitTextureMaterial"] =
    (source: THREE.Material) => {
      const basic = source as THREE.MeshBasicMaterial;
      if (!basic.isMeshBasicMaterial) return source;

      // Mesh 2024 declares KHR_materials_unlit, which GLTFLoader represents as a
      // MeshBasicMaterial. Preserve its source texture and render state, but use
      // the same rough non-metallic PBR path as the regular LoD tiles while
      // shadow mode is active. No mesh-specific lighting shader is involved.
      const material = new THREE.MeshStandardMaterial({
        color: basic.color,
        map: basic.map,
        alphaMap: basic.alphaMap,
        aoMap: basic.aoMap,
        aoMapIntensity: basic.aoMapIntensity,
        lightMap: basic.lightMap,
        lightMapIntensity: basic.lightMapIntensity,
        roughness: 1,
        metalness: 0,
        opacity: basic.opacity,
        transparent: basic.transparent,
        depthTest: basic.depthTest,
        depthWrite: basic.depthWrite,
        alphaTest: basic.alphaTest,
        side: basic.side,
        vertexColors: basic.vertexColors,
        fog: basic.fog,
        wireframe: basic.wireframe,
      });
      material.name = basic.name
        ? `${basic.name} · shadow-lit`
        : "tileset-shadow-lit";
      material.blending = basic.blending;
      material.blendSrc = basic.blendSrc;
      material.blendDst = basic.blendDst;
      material.blendEquation = basic.blendEquation;
      material.colorWrite = basic.colorWrite;
      material.depthFunc = basic.depthFunc;
      material.polygonOffset = basic.polygonOffset;
      material.polygonOffsetFactor = basic.polygonOffsetFactor;
      material.polygonOffsetUnits = basic.polygonOffsetUnits;
      material.toneMapped = basic.toneMapped;
      material.visible = basic.visible;
      material.userData = { ...basic.userData };
      // Decision MESH-CONTACT-BIAS (shadow-simulation/three/
      // TILED_SHADOW_PAGES.md): real geometry normals keep sun-away facades dark
      // up to their silhouette; a constant up-normal creates false bright rims.
      delete material.userData.__projPatched;
      delete material.userData.__baseOpacity;
      delete material.userData.__baseTransparent;
      delete material.userData.__baseDepthWrite;
      return material;
    };

  const disposeClayState: ThreeTilesRuntimeServices["disposeClayState"] = (
    mesh: THREE.Mesh,
    state: ClayMaterialState
  ) => {
    mesh.material = state.original;
    for (const material of dependencies.asMaterialArray(state.clay))
      material.dispose();
    runtimeState.clayMaterialStates.delete(mesh);
  };

  const restoreClayMaterials: ThreeTilesRuntimeServices["restoreClayMaterials"] =
    (root: THREE.Object3D) => {
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        const state = mesh.isMesh
          ? runtimeState.clayMaterialStates.get(mesh)
          : undefined;
        if (state) disposeClayState(mesh, state);
      });
    };

  const disposeLitTextureState: ThreeTilesRuntimeServices["disposeLitTextureState"] =
    (mesh: THREE.Mesh, state: LitTextureMaterialState) => {
      mesh.material = state.original;
      for (const material of state.generated) {
        if (runtimeState.originalShadowSides.has(material)) {
          material.shadowSide =
            runtimeState.originalShadowSides.get(material) ?? null;
          runtimeState.originalShadowSides.delete(material);
        }
        if (runtimeState.originalRenderSides.has(material)) {
          material.side =
            runtimeState.originalRenderSides.get(material) ?? material.side;
          runtimeState.originalRenderSides.delete(material);
        }
        material.dispose();
      }
      runtimeState.litTextureMaterialStates.delete(mesh);
    };

  const restoreLitTextureMaterials: ThreeTilesRuntimeServices["restoreLitTextureMaterials"] =
    (root: THREE.Object3D) => {
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        const state = mesh.isMesh
          ? runtimeState.litTextureMaterialStates.get(mesh)
          : undefined;
        if (state) disposeLitTextureState(mesh, state);
      });
    };

  const applyShadowCastingSide: ThreeTilesRuntimeServices["applyShadowCastingSide"] =
    (material: THREE.Material) => {
      if (runtimeState.shadowSimulationStyle) {
        if (!runtimeState.originalShadowSides.has(material)) {
          runtimeState.originalShadowSides.set(material, material.shadowSide);
        }
        const renderSide =
          runtimeState.separatedSurfaceRenderSides.get(material);
        if (
          renderSide !== undefined &&
          !runtimeState.originalRenderSides.has(material)
        ) {
          runtimeState.originalRenderSides.set(material, material.side);
          material.side = renderSide;
          material.needsUpdate = true;
        }
        // Mesh walls/roofs and photogrammetric surfaces occlude from either side.
        // Decision: engines/maplibre/README.md#mesh-memory-and-shadow-casting.
        material.shadowSide = THREE.DoubleSide;
        return;
      }

      if (runtimeState.originalShadowSides.has(material)) {
        material.shadowSide =
          runtimeState.originalShadowSides.get(material) ?? null;
        runtimeState.originalShadowSides.delete(material);
      }
      if (runtimeState.originalRenderSides.has(material)) {
        material.side =
          runtimeState.originalRenderSides.get(material) ?? material.side;
        runtimeState.originalRenderSides.delete(material);
        material.needsUpdate = true;
      }
    };

  const restoreShadowSides: ThreeTilesRuntimeServices["restoreShadowSides"] =
    () => {
      for (const [material, shadowSide] of runtimeState.originalShadowSides) {
        material.shadowSide = shadowSide;
        material.needsUpdate = true;
      }
      runtimeState.originalShadowSides.clear();
      for (const [material, side] of runtimeState.originalRenderSides) {
        material.side = side;
        material.needsUpdate = true;
      }
      runtimeState.originalRenderSides.clear();
    };

  // A translucent tileset writes no depth in its colour pass, and three sorts
  // transparent meshes, not triangles: a wall drawn after the roof in front of
  // it showed through at full strength. A depth-only copy of each mesh is
  // opaque, so it renders before every transparent mesh, and the colour pass
  // then only blends the front surface of each pixel over the map.
  const depthPrepasses = new WeakMap<
    THREE.Mesh,
    { twin: THREE.Mesh; sources: THREE.Material[]; release: () => void }
  >();

  const buildDepthPrepassMaterial = (source: THREE.Material) => {
    const material = source.clone();
    material.name = source.name ? `${source.name} · depth` : "tileset-depth";
    material.colorWrite = false;
    material.depthWrite = true;
    material.depthTest = true;
    material.transparent = false;
    material.opacity = 1;
    // Written a little behind the surface, so the colour pass passes its
    // LessEqual test on that surface even where the two programs round apart.
    material.polygonOffset = true;
    material.polygonOffsetFactor = source.polygonOffsetFactor + 1;
    material.polygonOffsetUnits = source.polygonOffsetUnits + 1;
    dependencies.patchMaterialForProjection(material);
    return material;
  };

  const syncDepthPrepass = (
    mesh: THREE.Mesh,
    enabled: boolean,
    originals: THREE.Material[],
    receiver: boolean,
    forceOpaque: boolean
  ) => {
    // A copy, so a swap inside the mesh's own material array still shows.
    const sources = [...dependencies.asMaterialArray(mesh.material)];
    let prepass = depthPrepasses.get(mesh);
    if (
      prepass &&
      (!enabled ||
        prepass.sources.length !== sources.length ||
        prepass.sources.some((source, index) => source !== sources[index]))
    ) {
      prepass.release();
      prepass = undefined;
    }
    if (!enabled) return;
    if (!prepass) {
      const depthMaterials = sources.map(buildDepthPrepassMaterial);
      const twin = new THREE.Mesh(
        mesh.geometry,
        Array.isArray(mesh.material) ? depthMaterials : depthMaterials[0]
      );
      twin.name = mesh.name ? `${mesh.name} · depth` : "tileset-depth";
      twin.userData[TILE_DEPTH_PREPASS_FLAG] = true;
      twin.castShadow = false;
      twin.receiveShadow = false;
      twin.frustumCulled = true;
      twin.renderOrder = mesh.renderOrder;
      // Picks and ground probes hit the display mesh, never its copy.
      twin.raycast = () => {};
      mesh.add(twin);
      // The tiles group only walks its children when it moves itself.
      twin.updateMatrixWorld(true);
      const release = () => {
        for (const source of sources)
          source.removeEventListener("dispose", release);
        mesh.remove(twin);
        for (const material of depthMaterials) material.dispose();
        depthPrepasses.delete(mesh);
      };
      // The tiles renderer disposes a tile's materials when it unloads it,
      // and a clay or lit swap disposes the generated ones it replaces.
      for (const source of sources) source.addEventListener("dispose", release);
      prepass = { twin, sources, release };
      depthPrepasses.set(mesh, prepass);
    }
    const materials = dependencies.asMaterialArray(prepass.twin.material);
    materials.forEach((material, index) => {
      const source = sources[index];
      const original = originals[index] ?? source;
      // A surface that blends by design (glass, foliage) keeps the old
      // behaviour: its clear texels must not hide what lies behind them.
      material.visible =
        source.visible &&
        (forceOpaque ||
          !(
            (original.userData.__baseTransparent as boolean | undefined) ??
            original.transparent
          ));
      material.side = source.side;
      material.alphaTest = source.alphaTest;
      if ("wireframe" in material) {
        (material as THREE.Material & { wireframe: boolean }).wireframe =
          runtimeState.wireframe;
      }
      setTileShadowMaterialReceiver(material, receiver);
      material.needsUpdate = true;
    });
  };

  // One for the whole tileset; three sets side and visibility per draw.
  let cutoutDepthMaterial: THREE.MeshDepthMaterial | null = null;
  const syncCutoutShadow = (mesh: THREE.Mesh) => {
    const cut =
      runtimeState.cutoutTiles.isActive() &&
      // three keeps a depth material per alpha-tested texture (foliage); such
      // a mesh goes on casting its own outline
      dependencies
        .asMaterialArray(mesh.material)
        .every((material) => material.alphaTest === 0);
    if (cut) {
      mesh.customDepthMaterial = cutoutDepthMaterial ??=
        createCutoutDepthMaterial(runtimeState.cutoutUniforms);
    } else if (
      cutoutDepthMaterial &&
      mesh.customDepthMaterial === cutoutDepthMaterial
    ) {
      mesh.customDepthMaterial = undefined;
    }
  };

  const applyMaterialFlags: ThreeTilesRuntimeServices["applyMaterialFlags"] = (
    root: THREE.Object3D
  ) => {
    dependencies.normalizeSeparatedBuildingSurfaces(root);
    root.userData.materialRevision = runtimeState.materialRevision;
    // The style opt-in controls colour/opacity overrides, never participation
    // in lighting. Unlit source textures still need a shadow-capable material.
    const appearance = runtimeState.options.shadowBuildingStyle
      ? runtimeState.shadowSimulationStyle
      : null;
    const useClayShading = runtimeState.whiteShading || usesBakedLightingClay();
    const effectiveClayColor = usesBakedLightingClay()
      ? BAKED_LIGHTING_CLAY_COLOR
      : runtimeState.clayColor;
    runtimeState.shadowAppearanceUniforms.uShadowUniformColorMix.value =
      appearance?.uniformColor
        ? clamp(appearance.uniformColorMix ?? 1, 0, 1)
        : 0;
    // Dataset colour correction is part of how the tileset is meant to look,
    // in the plain view as much as under the shadow simulation, which keeps
    // its own switch for it.
    const correctionEnabled =
      runtimeState.options.colorCorrection !== undefined &&
      (appearance ? appearance.textureColorCorrection === true : true);
    runtimeState.shadowAppearanceUniforms.uShadowTextureSaturation.value =
      clamp(
        (appearance?.textureSaturation ?? 1) *
          (correctionEnabled
            ? runtimeState.options.colorCorrection?.saturation ?? 1
            : 1),
        0,
        1
      );
    runtimeState.shadowAppearanceUniforms.uShadowTextureColorCorrection.value =
      correctionEnabled;
    // Not behind the style opt-in: the lit swap that darkens unlit photo
    // textures is not either, so its counterweight follows shadow mode.
    const brightness = runtimeState.shadowSimulationStyle?.textureBrightness;
    runtimeState.shadowAppearanceUniforms.uShadowTextureBrightness.value =
      brightness !== undefined && Number.isFinite(brightness)
        ? Math.max(brightness, 0)
        : 1;
    // The sun of the shadow simulation shades the faces itself.
    if (runtimeState.faceShadingUniforms)
      runtimeState.faceShadingUniforms.uFaceShadingStrength.value =
        runtimeState.shadowSimulationStyle
          ? 0
          : runtimeState.options.faceShading?.strength ??
            TILESET_FACE_SHADING_DEFAULT_STRENGTH;
    const forceOpaque = appearance?.fullOpacity === true;
    const translucent = runtimeState.opacity < 0.999;
    root.traverse((object) => {
      // The depth copy is set up together with the mesh it belongs to.
      if (object.userData[TILE_DEPTH_PREPASS_FLAG]) return;
      // The click highlight owns its material; a restyle would make it cast
      // shadows and take the tileset's clay or opacity.
      if (object.userData[TILE_HIGHLIGHT_FLAG]) return;
      // One publication walk owns all per-object render flags. Separate
      // frustum and outline walks multiplied the GLTF commit cost per tile.
      object.frustumCulled = false;
      if (object.userData[TILE_OUTLINE_FLAG]) {
        object.visible = runtimeState.outlineVisible;
      }
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Decision: README.md#linked-receivercaster-detail.
      // Three tests the observer AND each light's own frustum independently;
      // an offscreen chimney remains a caster when it intersects the light.
      // Disabling this submits the whole loaded city for every solar sample.
      mesh.frustumCulled = true;
      syncCutoutShadow(mesh);
      const role = getTileShadowRole(mesh);
      for (const material of dependencies.asMaterialArray(mesh.material))
        setTileShadowMaterialReceiver(material, true);
      if (hasDeferredGltfMaterials(mesh)) {
        mesh.castShadow = role?.caster ?? true;
        mesh.receiveShadow = false;
        // Transient placeholders never enter the long-lived material-restore maps.
        for (const material of dependencies.asMaterialArray(mesh.material))
          material.shadowSide = runtimeState.shadowSimulationStyle
            ? THREE.DoubleSide
            : null;
        depthPrepasses.get(mesh)?.release();
        return;
      }
      mesh.castShadow = role?.caster ?? true;
      mesh.receiveShadow = role?.receiver ?? true;
      let clayState = runtimeState.clayMaterialStates.get(mesh);
      let litTextureState = runtimeState.litTextureMaterialStates.get(mesh);
      if (useClayShading) {
        if (litTextureState) {
          disposeLitTextureState(mesh, litTextureState);
          litTextureState = undefined;
        }
        if (!clayState) {
          const original = mesh.material;
          const clay = Array.isArray(original)
            ? original.map(buildClayMaterial)
            : buildClayMaterial(original);
          clayState = { original, clay };
          runtimeState.clayMaterialStates.set(mesh, clayState);
          mesh.material = clay;
        }
      } else {
        if (clayState) {
          disposeClayState(mesh, clayState);
          clayState = undefined;
        }
        const sourceMaterials = dependencies.asMaterialArray(mesh.material);
        // Any unlit tileset, building models included: an unlit material would
        // keep its daylight colors and show neither sun side nor shadow.
        const needsLitTextureMaterial =
          runtimeState.shadowSimulationStyle !== null &&
          (litTextureState !== undefined ||
            sourceMaterials.some(
              (material) =>
                (material as THREE.MeshBasicMaterial).isMeshBasicMaterial
            ));
        if (needsLitTextureMaterial && !litTextureState) {
          const original = mesh.material;
          const generated: THREE.Material[] = [];
          const buildMaterial = (source: THREE.Material) => {
            const lit = buildLitTextureMaterial(source);
            if (lit !== source) generated.push(lit);
            return lit;
          };
          const lit = Array.isArray(original)
            ? original.map(buildMaterial)
            : buildMaterial(original);
          litTextureState = { original, lit, generated };
          runtimeState.litTextureMaterialStates.set(mesh, litTextureState);
          mesh.material = lit;
        } else if (!needsLitTextureMaterial && litTextureState) {
          disposeLitTextureState(mesh, litTextureState);
          litTextureState = undefined;
        }
      }

      const materials = dependencies.asMaterialArray(mesh.material);
      for (const material of materials) {
        // Clay materials already enforce the correct casting side. Apply it to
        // original textured PBR materials too, then restore their source
        // setting when shadow simulation ends.
        if (!clayState) applyShadowCastingSide(material);
        // The reorientation parent keeps tile coordinates in the same local
        // meter frame and projection as the point layers. Write that shared
        // depth so later point-cloud layers are hidden by nearer mesh faces.
        material.depthTest = true;
        if (material.userData.__baseOpacity === undefined) {
          material.userData.__baseOpacity = material.opacity;
          material.userData.__baseTransparent = material.transparent;
          material.userData.__baseDepthWrite = material.depthWrite;
        }
        // Full opacity normalizes the source material, not the user's layer
        // opacity. The layer/modal slider is the final multiplier in both modes.
        material.opacity =
          (forceOpaque ? 1 : (material.userData.__baseOpacity as number)) *
          runtimeState.opacity;
        material.transparent =
          translucent ||
          (!forceOpaque && (material.userData.__baseTransparent as boolean));
        material.depthWrite =
          !translucent &&
          (forceOpaque || (material.userData.__baseDepthWrite as boolean));
        if ("wireframe" in material) {
          (material as THREE.Material & { wireframe: boolean }).wireframe =
            runtimeState.wireframe;
        }
        if (useClayShading && "color" in material) {
          (material as THREE.Material & { color: THREE.Color }).color.copy(
            effectiveClayColor
          );
        }
        dependencies.patchMaterialForProjection(material);
        setTileShadowMaterialReceiver(material, role?.receiver ?? true);
        material.needsUpdate = true;
      }
      // Clay and lit swaps are built from the loaded materials, which alone
      // still carry the source's own transparency.
      syncDepthPrepass(
        mesh,
        translucent,
        dependencies.asMaterialArray(
          (clayState ?? litTextureState)?.original ?? mesh.material
        ),
        role?.receiver ?? true,
        forceOpaque
      );
    });
  };

  return {
    buildClayMaterial,
    buildLitTextureMaterial,
    disposeClayState,
    restoreClayMaterials,
    disposeLitTextureState,
    restoreLitTextureMaterials,
    applyShadowCastingSide,
    restoreShadowSides,
    applyMaterialFlags,
  };
}
