import "./shared-three-scene-layer.test-support";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  clearMapStyleGroundBeforeThreeTerrain,
  installRenderTargetDepthRangeBridge,
  mapLibreSkyHorizonRow,
} from "./shared-three-scene-render-context";

describe("shared three scene layer.render context", () => {
  it("uses canonical depth for offscreen targets and MapLibre depth on main", () => {
    const events: string[] = [];
    const hostFramebuffer = {} as WebGLFramebuffer;
    let activeFramebuffer: WebGLFramebuffer | null = hostFramebuffer;
    const originalSetRenderTarget = vi.fn((target: unknown) => {
      events.push(target === null ? "target:main" : "target:offscreen");
      activeFramebuffer = target === null ? null : (target as WebGLFramebuffer);
    });
    const renderer = {
      setRenderTarget: originalSetRenderTarget,
    } as unknown as Pick<THREE.WebGLRenderer, "setRenderTarget">;
    const gl = {
      FRAMEBUFFER: 0x8d40,
      FRAMEBUFFER_BINDING: 0x8ca6,
      getParameter: vi.fn(() => activeFramebuffer),
      bindFramebuffer: vi.fn(
        (_target: number, framebuffer: WebGLFramebuffer | null) => {
          activeFramebuffer = framebuffer;
          events.push(
            framebuffer === hostFramebuffer
              ? "framebuffer:host"
              : "framebuffer:other"
          );
        }
      ),
      depthRange: vi.fn((near: number, far: number) => {
        events.push(`depth:${near}:${far}`);
      }),
    };
    const bridge = installRenderTargetDepthRangeBridge(renderer, gl);

    bridge.render([0, 0.985], () => {
      renderer.setRenderTarget({} as THREE.WebGLRenderTarget);
      renderer.setRenderTarget(null);
      expect(activeFramebuffer).toBe(hostFramebuffer);
    });

    expect(events).toEqual([
      "target:offscreen",
      "depth:0:1",
      "target:main",
      "framebuffer:host",
      "depth:0:0.985",
      "framebuffer:host",
      "depth:0:0.985",
    ]);
    expect(activeFramebuffer).toBe(hostFramebuffer);

    bridge.dispose();
    renderer.setRenderTarget(null);
    expect(originalSetRenderTarget).toHaveBeenCalledTimes(3);
    expect(gl.depthRange).toHaveBeenCalledTimes(3);
  });

  it("restores nested host targets through Three's cache even when capture throws", () => {
    const host = {} as WebGLFramebuffer;
    const outerTarget = {} as THREE.WebGLRenderTarget;
    const innerTarget = {} as THREE.WebGLRenderTarget;
    let bound: unknown = host;
    let cached: unknown = null;
    const gl = {
      FRAMEBUFFER: 0x8d40,
      FRAMEBUFFER_BINDING: 0x8ca6,
      getParameter: vi.fn(() => bound),
      bindFramebuffer: vi.fn((_target: number, framebuffer: unknown) => {
        bound = framebuffer;
      }),
      depthRange: vi.fn(),
    };
    const state = {
      bindFramebuffer: vi.fn(
        (target: number, framebuffer: WebGLFramebuffer | null) => {
          if (cached === framebuffer) return;
          gl.bindFramebuffer(target, framebuffer);
          cached = framebuffer;
        }
      ),
    };
    const original = vi.fn((target: THREE.WebGLRenderTarget | null) => {
      state.bindFramebuffer(
        gl.FRAMEBUFFER,
        target as unknown as WebGLFramebuffer | null
      );
    });
    const renderer = { setRenderTarget: original, state };
    const bridge = installRenderTargetDepthRangeBridge(renderer, gl);
    const failure = new Error("capture failed");

    expect(() =>
      bridge.render([0, 0.985], () => {
        renderer.setRenderTarget(outerTarget);
        expect(() =>
          bridge.render([0, 1], () => {
            renderer.setRenderTarget(innerTarget);
            renderer.setRenderTarget(null);
            expect(bound).toBe(outerTarget);
            expect(cached).toBe(outerTarget);
            expect(gl.depthRange).toHaveBeenLastCalledWith(0, 1);
            throw failure;
          })
        ).toThrow(failure);
        expect(bound).toBe(outerTarget);
        renderer.setRenderTarget(null);
        expect(bound).toBe(host);
        expect(cached).toBe(host);
        expect(gl.depthRange).toHaveBeenLastCalledWith(0, 0.985);
        renderer.setRenderTarget(innerTarget);
        throw failure;
      })
    ).toThrow(failure);

    expect(bound).toBe(host);
    expect(cached).toBe(host);
    expect(gl.depthRange).toHaveBeenLastCalledWith(0, 0.985);
    const depthCalls = gl.depthRange.mock.calls.length;
    renderer.setRenderTarget(null);
    expect(bound).toBeNull();
    expect(gl.depthRange).toHaveBeenCalledTimes(depthCalls);
    bridge.dispose();
    expect(renderer.setRenderTarget).toBe(original);
  });

  it("places the sky horizon where MapLibre's sky shader does", () => {
    const transform = {
      pitch: 80,
      roll: 0,
      height: 900,
      cameraToCenterDistance: 1000,
    };
    const expected =
      (450 +
        1000 *
          Math.min(
            Math.tan((10 * Math.PI) / 180) * 0.85,
            Math.tan((9.25 * Math.PI) / 180)
          )) *
      2;
    expect(mapLibreSkyHorizonRow(transform, 2)).toBeCloseTo(expected);
    expect(mapLibreSkyHorizonRow({ ...transform, roll: 5 }, 2)).toBeUndefined();
  });

  it("clears the ground colour below the sky horizon only", () => {
    const events: string[] = [];
    const gl = {
      COLOR_BUFFER_BIT: 0x4000,
      DEPTH_BUFFER_BIT: 0x0100,
      COLOR_CLEAR_VALUE: 0x0c22,
      SCISSOR_TEST: 0x0c11,
      drawingBufferWidth: 800,
      drawingBufferHeight: 600,
      depthMask: vi.fn(),
      depthRange: vi.fn(),
      clearDepth: vi.fn(),
      clearColor: vi.fn(),
      getParameter: vi.fn(),
      clear: vi.fn((bits: number) => events.push(`clear:${bits}`)),
      enable: vi.fn(() => events.push("scissor:on")),
      disable: vi.fn(() => events.push("scissor:off")),
      scissor: vi.fn((x: number, y: number, w: number, h: number) =>
        events.push(`box:${x},${y},${w},${h}`)
      ),
    };

    clearMapStyleGroundBeforeThreeTerrain(
      gl as never,
      [0, 0.985],
      true,
      [0, 0, 0, 0],
      412.7
    );

    expect(events).toEqual([
      "clear:256",
      "scissor:on",
      "box:0,0,800,412",
      "clear:16384",
      "scissor:off",
      "box:0,0,800,600",
    ]);
  });
});
