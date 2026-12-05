import * as THREE from "three";

/**
 * Ripples on the flood water: the linear wave equation
 * ∂²h/∂t² = c²∇²h on a square grid on the GPU, stepped with the standard
 * explicit three-level scheme (central differences in time and space):
 *
 *   h⁺ = h + k(h − h⁻) + C²∇²h + ν∇²(h − h⁻)
 *
 * h⁺, h and h⁻ are the heights of the next, current and previous step, ∇² the
 * five-point Laplacian, C = c·Δt/Δx the Courant number, k the share of the
 * motion one step keeps (plain friction) and ν a viscous term that damps short
 * waves much faster than long ones, as in thicker water. Two float textures
 * take turns; red holds h and green h⁻, both in metres.
 *
 * The field covers a square of the scene around a centre that follows the
 * view; moving the centre shifts the field by whole texels, so the waves stay
 * where they are on the ground. A sponge layer along the edges absorbs what
 * reaches it, so nothing bounces back. A pole in the water is a fixed point
 * the waves run around and reflect from.
 *
 * Everything is in scene-local metres (x east, z south), the frame of the
 * flood layer's mesh.
 */

/** texels per side */
export const RIPPLE_RESOLUTION = 1024;
const RESOLUTION = RIPPLE_RESOLUTION;
/** metres per texel: fine enough for rings a hand's width apart */
const TEXEL_METERS = 1 / 16;
/** metres per side */
export const RIPPLE_FIELD_METERS = RESOLUTION * TEXEL_METERS;
/** steps per second */
const STEPS_PER_SECOND = 32;
/** m/s, near what small ripples do on real water */
const WAVE_SPEED = 1.2;
/**
 * C², the squared Courant number; the explicit 2D scheme is stable for
 * C² ≤ 0.5. With 1.2 m/s, 32 steps/s and 1/16 m texels it is 0.36, which
 * leaves room for the viscous term (see MAX_VISCOUS).
 */
const COURANT2 = Math.min(
  0.49,
  (WAVE_SPEED / STEPS_PER_SECOND / TEXEL_METERS) ** 2
);
/** a hidden tab or a stalled frame does not catch up more than this */
const MAX_STEPS_PER_FRAME = 4;
/** motion kept per step; 32 steps a second halve a wave in about 2.5 s */
const MOTION_KEPT = 0.9914;
/**
 * ν at viscosity 1. The shortest wave on the grid (∇² = −8) stays stable while
 * kept − 8ν ≥ 4C² − 1, so ν may reach (1 + kept − 4C²) / 8, about 0.07 here;
 * 80 % of that keeps a margin.
 */
const MAX_VISCOUS = (0.8 * (1 + MOTION_KEPT - 4 * COURANT2)) / 8;
/** below this height (m) the field counts as calm and stops asking for frames */
const CALM_HEIGHT = 0.0005;

const QUAD_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** drops one pass takes; more wait for the next pass of the same frame */
const DROPS_PER_PASS = 32;
/** a stalled tab does not pile up drops without end */
const MAX_PENDING_DROPS = 512;

/**
 * A drop raises the surface by a smooth bump (1 − r²)², zero with zero slope at
 * its rim, and lets it go from rest: current and previous height rise alike.
 */
const DROP_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uState;
  // per drop: centre u, v, radius (uv), strength (metres, may be negative)
  uniform vec4 uDrops[${DROPS_PER_PASS}];
  uniform int uDropCount;
  varying vec2 vUv;
  void main() {
    vec4 state = texture2D(uState, vUv);
    for (int i = 0; i < ${DROPS_PER_PASS}; i++) {
      if (i >= uDropCount) break;
      vec4 drop = uDrops[i];
      vec2 offset = (vUv - drop.xy) / drop.z;
      float r2 = dot(offset, offset);
      if (r2 < 1.0) {
        float bump = (1.0 - r2) * (1.0 - r2) * drop.w;
        state.rg += vec2(bump);
      }
    }
    gl_FragColor = state;
  }
`;

const STEP_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uState;
  uniform vec2 uTexel;
  uniform float uCourant2;
  uniform float uKept;
  uniform float uViscous;
  uniform vec2 uObstacle;        // uv
  uniform float uObstacleRadius; // uv, 0: none
  varying vec2 vUv;
  void main() {
    // r: h, g: h of the step before
    vec2 c = texture2D(uState, vUv).rg;
    vec2 e = texture2D(uState, vUv + vec2(uTexel.x, 0.0)).rg;
    vec2 w = texture2D(uState, vUv - vec2(uTexel.x, 0.0)).rg;
    vec2 n = texture2D(uState, vUv - vec2(0.0, uTexel.y)).rg;
    vec2 s = texture2D(uState, vUv + vec2(0.0, uTexel.y)).rg;
    // five-point Laplacian of both steps
    vec2 lap = e + w + n + s - 4.0 * c;
    float next = c.r
      + uKept * (c.r - c.g)
      + uCourant2 * lap.x
      + uViscous * (lap.x - lap.y);
    vec2 state = vec2(next, c.r);
    // sponge: the last 5 % towards each edge soak up what arrives
    float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    state *= mix(0.9, 1.0, smoothstep(0.0, 0.05, edge));
    // the pole: the water at it does not move
    if (uObstacleRadius > 0.0 && length(vUv - uObstacle) < uObstacleRadius) {
      state = vec2(0.0);
    }
    gl_FragColor = vec4(state, 0.0, 1.0);
  }
`;

const SHIFT_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uState;
  uniform vec2 uOffset; // uv the field moved by
  varying vec2 vUv;
  void main() {
    vec2 from = vUv + uOffset;
    if (from.x < 0.0 || from.y < 0.0 || from.x > 1.0 || from.y > 1.0) {
      gl_FragColor = vec4(0.0);
    } else {
      gl_FragColor = texture2D(uState, from);
    }
  }
`;

export type RippleSim = {
  /** red: height in metres; sample it with `uv = (local - origin) / size` */
  readonly texture: () => THREE.Texture;
  /** scene-local metres of the field's (u = 0, v = 0) corner: x, z */
  readonly origin: THREE.Vector2;
  readonly sizeMeters: number;
  /** a drop at scene-local metres; applied with the next `advance` */
  drop: (x: number, z: number, radiusMeters: number, strengthMeters: number) => void;
  /** keeps the point inside the field's middle, shifting it if needed */
  follow: (x: number, z: number, margin?: number) => void;
  /** 0 to 1: how thick the water is; short waves die out first */
  setViscosity: (viscosity: number) => void;
  /** a fixed point the waves run around, or null */
  setObstacle: (x: number, z: number, radiusMeters: number) => void;
  clearObstacle: () => void;
  /** runs the pending drops, shifts and the steps that `seconds` call for */
  advance: (renderer: THREE.WebGLRenderer, seconds: number) => void;
  /** whether waves are still under way, so frames are worth drawing */
  isActive: () => boolean;
  dispose: () => void;
};

export const createRippleSim = (): RippleSim => {
  const makeTarget = () =>
    new THREE.WebGLRenderTarget(RESOLUTION, RESOLUTION, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    });
  let read = makeTarget();
  let write = makeTarget();
  /** both targets start at zero; three does not clear a new target itself */
  let cleared = false;

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);

  const texel = new THREE.Vector2(1 / RESOLUTION, 1 / RESOLUTION);
  const dropMaterial = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: DROP_FRAGMENT,
    uniforms: {
      uState: { value: null },
      uDrops: {
        value: Array.from({ length: DROPS_PER_PASS }, () => new THREE.Vector4()),
      },
      uDropCount: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const stepMaterial = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: STEP_FRAGMENT,
    uniforms: {
      uState: { value: null },
      uTexel: { value: texel },
      uCourant2: { value: COURANT2 },
      uKept: { value: MOTION_KEPT },
      uViscous: { value: 0 },
      uObstacle: { value: new THREE.Vector2() },
      uObstacleRadius: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const shiftMaterial = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader: SHIFT_FRAGMENT,
    uniforms: {
      uState: { value: null },
      uOffset: { value: new THREE.Vector2() },
    },
    depthTest: false,
    depthWrite: false,
  });
  const clearMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });

  /** the field's corner, on the texel grid so a shift moves whole texels */
  const origin = new THREE.Vector2(
    -RIPPLE_FIELD_METERS / 2,
    -RIPPLE_FIELD_METERS / 2
  );
  /** texels the field still has to move, applied with the next `advance` */
  const pendingShift = new THREE.Vector2(0, 0);
  /** metres; turned into uv after any pending shift */
  const pendingDrops: { x: number; z: number; r: number; s: number }[] = [];
  let obstacle: { x: number; z: number; r: number } | null = null;
  let stepBudget = 0;
  /** seconds since the last drop; the field is calm after a while */
  let sinceDrop = Infinity;
  let initialized = false;

  const toUv = (x: number, z: number) => ({
    u: (x - origin.x) / RIPPLE_FIELD_METERS,
    v: (z - origin.y) / RIPPLE_FIELD_METERS,
  });

  const pass = (
    renderer: THREE.WebGLRenderer,
    material: THREE.Material,
    swap: boolean
  ) => {
    quad.material = material;
    renderer.setRenderTarget(write);
    renderer.render(scene, camera);
    if (swap) {
      const t = read;
      read = write;
      write = t;
    }
  };

  const follow = (x: number, z: number, margin = 0.3) => {
    const lo = margin * RIPPLE_FIELD_METERS;
    const hi = (1 - margin) * RIPPLE_FIELD_METERS;
    const cx = origin.x + pendingShift.x * TEXEL_METERS;
    const cz = origin.y + pendingShift.y * TEXEL_METERS;
    const rx = x - cx;
    const rz = z - cz;
    if (initialized && rx >= lo && rx <= hi && rz >= lo && rz <= hi) return;
    // put the point in the middle, on the texel grid
    const targetX =
      Math.round((x - RIPPLE_FIELD_METERS / 2) / TEXEL_METERS) * TEXEL_METERS;
    const targetZ =
      Math.round((z - RIPPLE_FIELD_METERS / 2) / TEXEL_METERS) * TEXEL_METERS;
    if (!initialized) {
      origin.set(targetX, targetZ);
      initialized = true;
      return;
    }
    pendingShift.set(
      Math.round((targetX - origin.x) / TEXEL_METERS),
      Math.round((targetZ - origin.y) / TEXEL_METERS)
    );
  };

  return {
    texture: () => read.texture,
    origin,
    sizeMeters: RIPPLE_FIELD_METERS,
    drop: (x, z, radiusMeters, strengthMeters) => {
      if (!initialized) follow(x, z);
      if (pendingDrops.length >= MAX_PENDING_DROPS) return;
      pendingDrops.push({ x, z, r: radiusMeters, s: strengthMeters });
      sinceDrop = 0;
    },
    follow,
    setViscosity: (viscosity) => {
      stepMaterial.uniforms.uViscous.value =
        Math.min(1, Math.max(0, viscosity)) * MAX_VISCOUS;
    },
    setObstacle: (x, z, radiusMeters) => {
      obstacle = { x, z, r: radiusMeters };
    },
    clearObstacle: () => {
      obstacle = null;
    },
    advance: (renderer, seconds) => {
      // MapLibre's framebuffer and viewport, which three neither knows nor
      // restores; three's own state cache is reset around the passes
      const gl = renderer.getContext();
      const framebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING) as
        | WebGLFramebuffer
        | null;
      const viewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
      const previousTarget = renderer.getRenderTarget();
      renderer.resetState();

      if (!cleared) {
        quad.material = clearMaterial;
        renderer.setRenderTarget(read);
        renderer.render(scene, camera);
        renderer.setRenderTarget(write);
        renderer.render(scene, camera);
        cleared = true;
      }

      if (pendingShift.x !== 0 || pendingShift.y !== 0) {
        shiftMaterial.uniforms.uState.value = read.texture;
        (shiftMaterial.uniforms.uOffset.value as THREE.Vector2).set(
          pendingShift.x / RESOLUTION,
          pendingShift.y / RESOLUTION
        );
        pass(renderer, shiftMaterial, true);
        origin.x += pendingShift.x * TEXEL_METERS;
        origin.y += pendingShift.y * TEXEL_METERS;
        pendingShift.set(0, 0);
      }

      const slots = dropMaterial.uniforms.uDrops.value as THREE.Vector4[];
      for (let start = 0; start < pendingDrops.length; start += DROPS_PER_PASS) {
        const batch = pendingDrops.slice(start, start + DROPS_PER_PASS);
        batch.forEach((d, i) => {
          const { u, v } = toUv(d.x, d.z);
          slots[i].set(u, v, d.r / RIPPLE_FIELD_METERS, d.s);
        });
        dropMaterial.uniforms.uDropCount.value = batch.length;
        dropMaterial.uniforms.uState.value = read.texture;
        pass(renderer, dropMaterial, true);
      }
      pendingDrops.length = 0;

      if (obstacle) {
        const { u, v } = toUv(obstacle.x, obstacle.z);
        (stepMaterial.uniforms.uObstacle.value as THREE.Vector2).set(u, v);
        stepMaterial.uniforms.uObstacleRadius.value =
          obstacle.r / RIPPLE_FIELD_METERS;
      } else {
        stepMaterial.uniforms.uObstacleRadius.value = 0;
      }
      stepBudget = Math.min(
        MAX_STEPS_PER_FRAME,
        stepBudget + seconds * STEPS_PER_SECOND
      );
      while (stepBudget >= 1) {
        stepMaterial.uniforms.uState.value = read.texture;
        pass(renderer, stepMaterial, true);
        stepBudget -= 1;
      }
      sinceDrop += seconds;

      renderer.setRenderTarget(previousTarget);
      renderer.resetState();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(viewport[0], viewport[1], viewport[2], viewport[3]);
    },
    // the strongest drop is gone to below CALM_HEIGHT after about this long
    isActive: () =>
      sinceDrop <
      Math.log(CALM_HEIGHT / 0.1) / Math.log(MOTION_KEPT) / STEPS_PER_SECOND,
    dispose: () => {
      read.dispose();
      write.dispose();
      quad.geometry.dispose();
      dropMaterial.dispose();
      stepMaterial.dispose();
      shiftMaterial.dispose();
      clearMaterial.dispose();
    },
  };
};
