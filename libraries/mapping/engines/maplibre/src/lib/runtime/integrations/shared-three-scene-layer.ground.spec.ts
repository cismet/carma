import { createProgressiveHost } from "./shared-three-scene-layer.test-support";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  clearDepthForMapStyleOverlays,
  clearMapStyleGroundBeforeThreeTerrain,
} from "./shared-three-scene-render-context";
import { configureMapStyleProjectedMaterial } from "./shared-three-map-style-material";

describe("shared three scene layer.ground", () => {
  it.each([false, true, undefined])(
    "preserves DEM under building-only style receivers (%s)",
    (providesTerrain) => {
      const host = createProgressiveHost();
      const clearColor = vi.fn();
      Object.assign(host.gl, {
        COLOR_BUFFER_BIT: 0x4000,
        COLOR_CLEAR_VALUE: 0x0c22,
        clearColor,
      });
      host.gl.getParameter.mockImplementation((parameter) =>
        parameter === 0x0b70
          ? [0, 0.985]
          : parameter === 0x0c22
          ? [0, 0, 0, 0]
          : host.hostFramebuffer
      );
      host.layer.setAccumulationController(null);
      // Isolate ground ownership; capture/material rendering has separate tests.
      host.layer.setMapStyleProjectionVisible(false);
      host.layer.addRuntime({
        id: "style-ground",
        originLngLat: [7.15, 51.25],
        root: new THREE.Group(),
        providesTerrain,
        receivesMapStyleTexture: true,
        update: vi.fn(),
        dispose: vi.fn(),
      });
      try {
        host.render();
        expect(clearColor).toHaveBeenCalledTimes(
          providesTerrain === false ? 0 : 2
        );
      } finally {
        host.layer.onRemove!(host.map as never, host.gl as never);
      }
    }
  );

  it("keeps a held ground out of the frame and leaves MapLibre's ground", () => {
    const host = createProgressiveHost();
    const clearColor = vi.fn();
    Object.assign(host.gl, {
      COLOR_BUFFER_BIT: 0x4000,
      COLOR_CLEAR_VALUE: 0x0c22,
      clearColor,
    });
    host.gl.getParameter.mockImplementation((parameter) =>
      parameter === 0x0b70
        ? [0, 0.985]
        : parameter === 0x0c22
        ? [0, 0, 0, 0]
        : host.hostFramebuffer
    );
    host.layer.setAccumulationController(null);
    host.layer.setMapStyleProjectionVisible(false);
    const root = new THREE.Group();
    const update = vi.fn();
    host.layer.addRuntime({
      id: "shadow-ground",
      originLngLat: [7.15, 51.25],
      root,
      providesTerrain: true,
      update,
      dispose: vi.fn(),
    });
    host.layer.setRuntimePresentationHeld!("shadow-ground", true);
    const drawnVisible: boolean[] = [];
    const renderer = host.layer.getRenderer!()!;
    vi.mocked(renderer.render).mockImplementation(() => {
      drawnVisible.push(root.visible);
    });
    try {
      host.render();
      // held: still updated, but MapLibre's frame stays and the ground is
      // hidden for the draw only
      expect(update).toHaveBeenCalled();
      expect(clearColor).not.toHaveBeenCalled();
      expect(drawnVisible).not.toHaveLength(0);
      expect(drawnVisible).not.toContain(true);
      expect(root.visible).toBe(true);

      host.map.triggerRepaint.mockClear();
      host.layer.setRuntimePresentationHeld!("shadow-ground", false);
      expect(host.map.triggerRepaint).toHaveBeenCalled();
      drawnVisible.length = 0;
      host.render();
      expect(clearColor).toHaveBeenCalledTimes(2);
      expect(drawnVisible).toContain(true);
    } finally {
      host.layer.onRemove!(host.map as never, host.gl as never);
    }
  });

  it("starts the shadow display transform with the shadow view, not while it is held", () => {
    const host = createProgressiveHost();
    const renderer = host.layer.getRenderer!()!;
    const addGround = () =>
      host.layer.addRuntime({
        id: "shadow-ground",
        originLngLat: [7.15, 51.25],
        root: new THREE.Group(),
        update: vi.fn(),
        dispose: vi.fn(),
      });
    try {
      expect(renderer.toneMapping).toBe(THREE.AgXToneMapping);
      addGround();
      host.layer.setRuntimePresentationHeld!("shadow-ground", true);
      // The plain view is still on screen: its baked colours stay as they are.
      expect(renderer.toneMapping).toBe(THREE.NoToneMapping);
      host.layer.setAccumulationController(null);
      host.layer.setAccumulationController(host.controller);
      expect(renderer.toneMapping).toBe(THREE.NoToneMapping);

      host.layer.setRuntimePresentationHeld!("shadow-ground", false);
      expect(renderer.toneMapping).toBe(THREE.AgXToneMapping);

      host.layer.setRuntimePresentationHeld!("shadow-ground", true);
      host.layer.removeRuntime("shadow-ground");
      expect(renderer.toneMapping).toBe(THREE.AgXToneMapping);

      addGround();
      host.layer.setRuntimePresentationHeld!("shadow-ground", true);
      host.layer.setAccumulationController(null);
      host.layer.setRuntimePresentationHeld!("shadow-ground", false);
      expect(renderer.toneMapping).toBe(THREE.NoToneMapping);
    } finally {
      host.layer.onRemove!(host.map as never, host.gl as never);
    }
  });

  it("projects the captured MapLibre ground pass before terrain lighting", () => {
    const material = new THREE.MeshLambertMaterial();
    const texture = new THREE.Texture();
    const sceneToClip = new THREE.Matrix4().makeTranslation(1, 2, 3);
    const uniforms = {
      texture: { value: texture },
      sceneToClip: { value: sceneToClip },
      enabled: { value: 1 },
      depthTexture: { value: null },
      depthEnabled: { value: 0 },
      depthNearFar: { value: new THREE.Vector2(1, 1000) },
      texelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    };
    const shader = {
      uniforms: {},
      vertexShader: "#include <common>\n#include <project_vertex>",
      fragmentShader:
        "#include <common>\n#include <map_fragment>\n#include <opaque_fragment>",
    };

    configureMapStyleProjectedMaterial(material, uniforms);
    material.onBeforeCompile(shader as never, {} as never);

    expect(shader.uniforms).toMatchObject({
      carmaMapStyleTexture: uniforms.texture,
      carmaMapStyleSceneToClip: uniforms.sceneToClip,
      carmaMapStyleEnabled: uniforms.enabled,
      carmaMapStyleTexelSize: uniforms.texelSize,
    });
    expect(shader.vertexShader).toContain(
      "carmaMapStyleSceneToClip * modelMatrix"
    );
    expect(shader.fragmentShader).toContain(
      "diffuseColor.rgb = carmaMapStyleSRGBToLinear"
    );
    expect(shader.fragmentShader).toContain("diffuseColor.a = 1.0");
    const terrainDepthBranch = shader.fragmentShader
      .split("#ifndef CARMA_MAP_STYLE_OVERLAY")[1]
      .split("#else")[0];
    expect(terrainDepthBranch).toContain("return true;");
    expect(terrainDepthBranch).not.toContain("fragmentDistance");
    expect(material.customProgramCacheKey()).toContain(
      "carma-map-style-projection-v5"
    );
    expect(material.defines?.CARMA_MAP_STYLE_OVERLAY).toBeUndefined();
  });

  it("composites the captured pass over a textured receiver in overlay mode", () => {
    const material = new THREE.MeshStandardMaterial();
    const uniforms = {
      texture: { value: new THREE.Texture() },
      sceneToClip: { value: new THREE.Matrix4() },
      enabled: { value: 1 },
      depthTexture: { value: new THREE.Texture() },
      depthEnabled: { value: 1 },
      depthNearFar: { value: new THREE.Vector2(1, 1000) },
      texelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    };
    const shader = {
      uniforms: {},
      vertexShader: "#include <common>\n#include <project_vertex>",
      fragmentShader:
        "#include <common>\n#include <map_fragment>\n#include <opaque_fragment>",
    };

    configureMapStyleProjectedMaterial(material, uniforms, "overlay");
    material.onBeforeCompile(shader as never, {} as never);

    expect(material.defines?.CARMA_MAP_STYLE_OVERLAY).toBe("");
    expect(shader.fragmentShader).toContain("#ifdef CARMA_MAP_STYLE_OVERLAY");
    expect(shader.fragmentShader).toContain("carmaMapStyleOccludedByMesh");
    expect(shader.fragmentShader).toContain("carmaMapStyleLabelCoverage");
    expect(shader.fragmentShader.indexOf("carmaShade")).toBeLessThan(
      shader.fragmentShader.indexOf("#include <opaque_fragment>")
    );
    expect(shader.uniforms).toMatchObject({
      carmaMapStyleDepthTexture: uniforms.depthTexture,
      carmaMapStyleDepthEnabled: uniforms.depthEnabled,
      carmaMapStyleDepthNearFar: uniforms.depthNearFar,
    });
    expect(shader.fragmentShader).toContain("carmaMapStyleSample.a");
    expect(shader.fragmentShader).toContain("carmaMapStyleSampleGround");
    expect(shader.fragmentShader).toContain("carmaMapStyleMatchesReceiver");
    expect(material.customProgramCacheKey()).toContain("|overlay");

    configureMapStyleProjectedMaterial(material, uniforms, "replace");
    expect(material.defines?.CARMA_MAP_STYLE_OVERLAY).toBeUndefined();
    expect(material.customProgramCacheKey()).toContain("|replace");
  });

  it("clears mesh depth before MapLibre draws retained place labels", () => {
    const gl = {
      DEPTH_BUFFER_BIT: 0x00000100,
      clear: vi.fn(),
      clearDepth: vi.fn(),
      depthMask: vi.fn(),
      depthRange: vi.fn(),
    };

    clearDepthForMapStyleOverlays(gl, [0, 0.985]);

    expect(gl.depthMask).toHaveBeenCalledWith(true);
    expect(gl.depthRange.mock.calls).toEqual([
      [0, 1],
      [0, 0.985],
    ]);
    expect(gl.clearDepth).toHaveBeenCalledWith(1);
    expect(gl.clear).toHaveBeenCalledWith(gl.DEPTH_BUFFER_BIT);
  });

  it("clears MapLibre ground color and depth before Three replaces it", () => {
    const previousClearColor = new Float32Array([0.2, 0.3, 0.4, 1]);
    const gl = {
      COLOR_BUFFER_BIT: 0x00004000,
      DEPTH_BUFFER_BIT: 0x00000100,
      COLOR_CLEAR_VALUE: 0x0c22,
      clear: vi.fn(),
      clearColor: vi.fn(),
      clearDepth: vi.fn(),
      depthMask: vi.fn(),
      depthRange: vi.fn(),
      getParameter: vi.fn(() => previousClearColor),
    };

    clearMapStyleGroundBeforeThreeTerrain(gl, [0, 0.985]);

    expect(gl.clear).toHaveBeenCalledWith(
      gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT
    );
    expect(gl.clearColor.mock.calls).toEqual([
      [0, 0, 0, 0],
      [...previousClearColor],
    ]);
    expect(gl.depthRange.mock.calls).toEqual([
      [0, 1],
      [0, 0.985],
    ]);
  });

  it("restores a clear colour the caller knows without asking the GPU", () => {
    const gl = {
      COLOR_BUFFER_BIT: 0x00004000,
      DEPTH_BUFFER_BIT: 0x00000100,
      COLOR_CLEAR_VALUE: 0x0c22,
      clear: vi.fn(),
      clearColor: vi.fn(),
      clearDepth: vi.fn(),
      depthMask: vi.fn(),
      depthRange: vi.fn(),
      getParameter: vi.fn(),
    };

    clearMapStyleGroundBeforeThreeTerrain(gl, [0, 0.985], true, [0, 0, 0, 0]);

    expect(gl.getParameter).not.toHaveBeenCalled();
    expect(gl.clearColor.mock.calls).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
  });
});
