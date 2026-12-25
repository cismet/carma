import * as THREE from "three";

export type DepthRange = readonly [near: number, far: number];

export type RenderTargetDepthRangeBridge = {
  render: (depthRange: DepthRange, callback: () => void) => void;
  dispose: () => void;
};

type SharedCanvasViewportRenderer = Pick<THREE.WebGLRenderer, "setViewport">;

type OverlayDepthContext = Pick<
  WebGLRenderingContext,
  "DEPTH_BUFFER_BIT" | "clear" | "clearDepth" | "depthMask" | "depthRange"
>;

type GroundClearContext = OverlayDepthContext &
  Pick<
    WebGLRenderingContext,
    "COLOR_BUFFER_BIT" | "COLOR_CLEAR_VALUE" | "clearColor" | "getParameter"
  >;

/** Clear the shared framebuffer depth without disturbing MapLibre's range. */
const clearSharedDepthBuffer = (
  gl: OverlayDepthContext,
  mapLibreDepthRange: DepthRange
): void => {
  gl.depthMask(true);
  gl.depthRange(0, 1);
  gl.clearDepth(1);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.depthRange(mapLibreDepthRange[0], mapLibreDepthRange[1]);
};

/**
 * Remove MapLibre's captured ground pass from the shared framebuffer before
 * Three draws the actual terrain. The color remains available through the
 * framebuffer texture, but MapLibre's flat fill, DEM surface and skirts must
 * not survive as a second visible ground surface.
 */
export type ClearColorValue = readonly [
  r: number,
  g: number,
  b: number,
  a: number
];

export const clearMapStyleGroundBeforeThreeTerrain = (
  gl: GroundClearContext,
  mapLibreDepthRange: DepthRange,
  clearColor = true,
  /**
   * The clear colour to put back, when the caller knows it; reading it with
   * `getParameter` waits for the GPU to finish the frame so far.
   */
  knownClearColor?: ClearColorValue,
  /**
   * Framebuffer row (from the bottom) where MapLibre's sky begins, see
   * `mapLibreSkyHorizonRow`. The colour above it is the sky, not ground, and
   * stays. Undefined clears the colour of the whole canvas.
   */
  skyHorizonRow?: number
): void => {
  const savedClearColor =
    knownClearColor ?? (gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array);
  gl.depthMask(true);
  gl.depthRange(0, 1);
  gl.clearDepth(1);
  if (clearColor) {
    gl.clearColor(0, 0, 0, 0);
    if (skyHorizonRow === undefined) {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    } else {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      clearColorBelowRow(gl as SkyKeepingClearContext, skyHorizonRow);
    }
    gl.clearColor(
      savedClearColor[0],
      savedClearColor[1],
      savedClearColor[2],
      savedClearColor[3]
    );
  } else gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.depthRange(mapLibreDepthRange[0], mapLibreDepthRange[1]);
};

type SkyKeepingClearContext = GroundClearContext &
  Pick<
    WebGLRenderingContext,
    | "SCISSOR_TEST"
    | "enable"
    | "disable"
    | "scissor"
    | "drawingBufferWidth"
    | "drawingBufferHeight"
  >;

/**
 * Clears the colour of the rows below `row` only. Leaves the scissor test off
 * and the box on the whole canvas, as three's `resetState` does, which ran
 * just before.
 */
const clearColorBelowRow = (gl: SkyKeepingClearContext, row: number): void => {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const rows = Math.min(height, Math.max(0, Math.floor(row)));
  if (rows === 0) return;
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, 0, width, rows);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.SCISSOR_TEST);
  gl.scissor(0, 0, width, height);
};

/** MapLibre's `maxMercatorHorizonAngle` (src/geo/projection/mercator_utils.ts) */
const MAX_MERCATOR_HORIZON_ANGLE_DEG = 89.25;

export type SkyHorizonTransform = {
  pitch: number;
  roll: number;
  /** CSS pixels */
  height: number;
  cameraToCenterDistance: number;
};

/**
 * The framebuffer row (from the bottom) above which MapLibre draws its sky,
 * the same line `skyUniformValues` hands the sky shader (MapLibre 5.18,
 * `getMercatorHorizon`). Undefined while the view is rolled: the horizon
 * then runs at a slant and no row separates sky from ground.
 */
export const mapLibreSkyHorizonRow = (
  transform: SkyHorizonTransform,
  pixelRatio: number
): number | undefined => {
  if (transform.roll !== 0) return undefined;
  const toRad = Math.PI / 180;
  const horizon =
    transform.cameraToCenterDistance *
    Math.min(
      Math.tan((90 - transform.pitch) * toRad) * 0.85,
      Math.tan((MAX_MERCATOR_HORIZON_ANGLE_DEG - transform.pitch) * toRad)
    );
  return (transform.height / 2 + horizon) * pixelRatio;
};

/** Let the explicitly retained place-label layers render above Three. */
export const clearDepthForMapStyleOverlays = clearSharedDepthBuffer;

/**
 * Give the render camera the real local-scene pose while retaining MapLibre's
 * exact scene-to-clip transform.
 *
 * MapLibre supplies the complete scene-to-clip matrix, whereas Three expects
 * separate projection and view matrices. Compensating the projection by the
 * camera world matrix keeps `projection * view` unchanged and makes Three's
 * view-space shader inputs describe the synthesized map camera correctly.
 */
export const configureSharedRenderCamera = (
  renderCamera: THREE.PerspectiveCamera,
  lodCamera: THREE.PerspectiveCamera,
  sceneToClipMatrix: THREE.Matrix4
): void => {
  renderCamera.position.copy(lodCamera.position);
  renderCamera.quaternion.copy(lodCamera.quaternion);
  renderCamera.scale.copy(lodCamera.scale);
  renderCamera.up.copy(lodCamera.up);
  renderCamera.fov = lodCamera.fov;
  renderCamera.aspect = lodCamera.aspect;
  renderCamera.near = lodCamera.near;
  renderCamera.far = lodCamera.far;
  renderCamera.zoom = lodCamera.zoom;
  renderCamera.focus = lodCamera.focus;
  renderCamera.filmGauge = lodCamera.filmGauge;
  renderCamera.filmOffset = lodCamera.filmOffset;
  renderCamera.matrix.copy(lodCamera.matrix);
  renderCamera.matrixWorld.copy(lodCamera.matrixWorld);
  renderCamera.matrixWorldInverse.copy(lodCamera.matrixWorldInverse);
  renderCamera.projectionMatrix
    .copy(sceneToClipMatrix)
    .multiply(renderCamera.matrixWorld);
  renderCamera.projectionMatrixInverse
    .copy(renderCamera.projectionMatrix)
    .invert();
};

/**
 * Keep Three's main-framebuffer viewport in sync with the canvas MapLibre owns.
 *
 * WebGLRenderer snapshots the canvas dimensions when it is constructed. A
 * later MapLibre resize changes the shared canvas drawing buffer without
 * updating Three's private main viewport. After rendering a shadow map, Three
 * would therefore restore that stale viewport and stretch or clip the scene.
 * Updating only the viewport avoids calling `setSize`, which would write back
 * to a canvas whose size lifecycle belongs to MapLibre.
 */
export const syncSharedCanvasViewport = (
  renderer: SharedCanvasViewportRenderer,
  canvas: Pick<HTMLCanvasElement, "width" | "height"> &
    Partial<Pick<HTMLCanvasElement, "clientWidth" | "clientHeight">>,
  viewport: THREE.Vector2,
  cssViewport?: THREE.Vector2
): void => {
  const width = Math.max(1, canvas.width);
  const height = Math.max(1, canvas.height);
  // Decision: TILES_COVERAGE.md#css-pixel-error-targets. Layout can change
  // without resizing the backing buffer (for example, a DPR transition).
  cssViewport?.set(canvas.clientWidth || width, canvas.clientHeight || height);
  if (viewport.x === width && viewport.y === height) return;
  viewport.set(width, height);
  renderer.setViewport(0, 0, width, height);
};

/**
 * Three.js does not track `gl.depthRange`. MapLibre intentionally compresses
 * the main 3D depth range to leave room for later style layers, but that range
 * must not leak into Three's offscreen shadow maps: their lookup coordinates
 * are always normalized to [0, 1]. Route offscreen targets to the canonical
 * range while preserving MapLibre's range for the shared main framebuffer.
 */
export const installRenderTargetDepthRangeBridge = (
  renderer: Pick<THREE.WebGLRenderer, "setRenderTarget"> & {
    state?: Pick<THREE.WebGLRenderer["state"], "bindFramebuffer">;
  },
  gl: Pick<
    WebGLRenderingContext,
    | "depthRange"
    | "getParameter"
    | "bindFramebuffer"
    | "FRAMEBUFFER"
    | "FRAMEBUFFER_BINDING"
  >
): RenderTargetDepthRangeBridge => {
  const originalSetRenderTarget = renderer.setRenderTarget;
  let activeContext: {
    depthRange: DepthRange;
    framebuffer: WebGLFramebuffer | null;
  } | null = null;
  const bindHostFramebuffer = (framebuffer: WebGLFramebuffer | null) => {
    // Keep Three's framebuffer cache in sync; a raw GL bind alone lets its next
    // setRenderTarget(null) incorrectly skip rebinding the browser framebuffer.
    if (renderer.state) {
      renderer.state.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    }
  };

  renderer.setRenderTarget = function (...args) {
    originalSetRenderTarget.apply(renderer, args);
    if (!activeContext) return;
    if (args[0] === null) {
      // Restore immediately, not only at the outer callback's end: the next
      // draw is already a main-scene pass (e.g. after a hard corridor capture).
      bindHostFramebuffer(activeContext.framebuffer);
      gl.depthRange(...activeContext.depthRange);
    } else {
      gl.depthRange(0, 1);
    }
  };

  return {
    render(depthRange, callback) {
      // MapLibre may render custom layers into an internal framebuffer. Three
      // does not know about it and setRenderTarget(null) binds the browser's
      // default framebuffer after an offscreen shadow/accumulation pass.
      const hostFramebuffer = gl.getParameter(
        gl.FRAMEBUFFER_BINDING
      ) as WebGLFramebuffer | null;
      const previousContext = activeContext;
      activeContext = { depthRange, framebuffer: hostFramebuffer };
      try {
        callback();
      } finally {
        activeContext = previousContext;
        bindHostFramebuffer(hostFramebuffer);
        gl.depthRange(depthRange[0], depthRange[1]);
      }
    },
    dispose() {
      activeContext = null;
      renderer.setRenderTarget = originalSetRenderTarget;
    },
  };
};
