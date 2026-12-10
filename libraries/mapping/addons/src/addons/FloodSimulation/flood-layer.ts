import {
  MercatorCoordinate,
  type CustomLayerInterface,
  type CustomRenderMethodInput,
  type Map as MaplibreMap,
  type MapMouseEvent,
} from "maplibre-gl";
import * as THREE from "three";

import {
  getMapPlaneHeight,
  getSharedThreeSceneLayer,
  hasStandaloneTerrain,
  type SharedThreeSceneLayer,
  type SharedThreeSceneRuntime,
} from "@carma-mapping/engines/maplibre";

import type { FloodLook } from "./flood-actions";
import {
  buildSurfaceSoup,
  loadSurfaceLayer,
  loadSurfaceTile,
  surfaceTileId,
  surfaceTilesForView,
  type FloodSurfaceSource,
  type SurfaceLayer,
  type SurfaceTileKey,
} from "./model-surface";
import type { QuantizedMeshTile } from "./quantized-mesh";
import {
  createRippleSim,
  RIPPLE_RESOLUTION,
  type RippleSim,
} from "../../lib/caged-addons";
import { WATER_LOOK_DEFAULT, WATER_SKIES, type WaterLook } from "./water-look";
import {
  loadTerrainPatch,
  NO_DATA_BELOW,
  patchCovers,
  sameRect,
  tileRectForView,
  type ResolvedFloodTerrainSource,
  type TerrainPatch,
  type TileRect,
} from "./terrain-patch";

/**
 * The water as a MapLibre custom layer drawn with three.js.
 *
 * One quad, no terrain mesh. The quad spans the loaded DEM patch and its
 * fragment shader looks the ground height up in the patch texture, so a
 * fragment whose ground is above the water level is discarded and the
 * shoreline follows the DEM at texel resolution, about a metre at z16. The
 * ground itself stays whatever the map draws: the flat basemap, or MapLibre's
 * draped terrain when that is on, in which case the quad sits at the water's
 * true height and is depth-tested against the relief.
 *
 * The rest is lighting, not geometry. Colour deepens with the water depth.
 * Three short wave trains and one long swell give the surface an analytic
 * normal, and a fixed sun turns that into glints and a little slope shading.
 * A current drifts the whole pattern, leans the wave fronts across the flow
 * and draws faint streaks along it. The shoreline gets a light, broken band.
 * All of it is tuned by a `FloodLook` and fades out towards overview scale,
 * where a wave would be smaller than a screen pixel. This is a city's map, so
 * the defaults stay well short of a rendering demo.
 *
 * Where it is drawn depends on the map. On its own the water is a custom layer
 * in the style, placed by `beforeId`. Once the map has a shared three.js scene
 * (a city mesh, LoD2 tiles), that scene draws last over everything below it in
 * the style, so the water moves into it as an overlay runtime and is tested
 * against the depth the mesh and the buildings have just written.
 */

export const FLOOD_LAYER_ID = "carma-flood-simulation";

export type FloodLayerOptions = {
  map: MaplibreMap;
  id?: string;
  terrain: ResolvedFloodTerrainSource;
  /** water level in the DEM's height frame (DHHN2016 metres for the NRW DGM1) */
  level: number;
  /**
   * A flood model's water surface. With it the water stands where and as high
   * as the model says, place by place, and `level` is ignored; without it the
   * water is the flat `level` everywhere.
   */
  surface?: FloodSurfaceSource;
  /** 0..1 */
  opacity: number;
  /** how the water looks and moves */
  look: FloodLook;
  /** MapLibre layer the water is inserted before; default: on top */
  beforeId?: string;
  /**
   * Whether the water moves, which keeps the map repainting while it does.
   * Default: true. A look with both speeds at zero repaints nothing either way.
   */
  animate?: boolean;
  /**
   * Experiment: ripples on the water. The pointer stirs it, a pole put in
   * with `setPole` sends rings out, now and then a drop falls, and the sky is
   * mirrored in the surface at grazing angles. Default: off. The simulation
   * is caged; without cage the water lies still.
   */
  ripples?: boolean;
  /** with `ripples`: the pointer moving over the water leaves a wake. Default: off. */
  rippleWithPointer?: boolean;
  /** with `ripples`: colour, sky, restlessness and rain. Default: WATER_LOOK_DEFAULT */
  waterLook?: WaterLook;
  /** the bounds of every patch that lands, for the slider's range */
  onPatch?: (stats: {
    minHeight: number;
    maxHeight: number;
    hasData: boolean;
  }) => void;
  /** the lowest and highest water level of the model surface in view */
  onSurface?: (stats: { minLevel: number; maxLevel: number; hasWater: boolean }) => void;
  onLoadingChange?: (loading: boolean) => void;
  onError?: (error: unknown) => void;
};

export type FloodLayerHandle = {
  setLevel: (level: number) => void;
  setOpacity: (opacity: number) => void;
  setLook: (look: FloodLook) => void;
  /**
   * With `ripples`: a pole stands in the water here, the waves run around it;
   * a new spot sends rings out as if it had just been put in. null: none.
   */
  setPole: (lngLat: [number, number] | null) => void;
  /** with `ripples`: a new colour, sky, restlessness or rain, taking effect at once */
  setWaterLook: (look: WaterLook) => void;
  destroy: () => void;
};

/**
 * The swatches: shallow water and deep water. Shallow is the blue of the
 * Cesium flooding map (0.4, 0.4, 0.85), which reads as water over asphalt and
 * roofs alike; deep is a darker shade of it.
 */
const SHALLOW_COLOR = "#6666d9";
const DEEP_COLOR = "#3a3aa6";

/** repaints per second while the water moves */
const ANIMATION_FPS = 30;

/** the sun, in scene axes (x east, y up, z south): from the north-west, well up */
const LIGHT_DIRECTION = new THREE.Vector3(-0.45, 0.8, -0.4).normalize();
/** Blinn half vector for a viewer looking straight down */
const HALF_VECTOR = LIGHT_DIRECTION.clone().add(new THREE.Vector3(0, 1, 0)).normalize();
/** how tight the glints are */
const GLINT_EXPONENT = 60;

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vLocal;
  #ifdef MODEL_SURFACE
    attribute float aSurface;
    attribute float aWet;
    uniform float uHeightScale;
    varying float vSurface;
    varying float vWet;
  #endif
  void main() {
    vec3 p = position;
    #ifdef MODEL_SURFACE
      // each vertex stands at the model's water level; 0 on a flat map
      p.y = aSurface * uHeightScale;
      vSurface = aSurface;
      vWet = aWet;
    #endif
    // scene-local metres from the layer's origin; the group above the mesh
    // only places them in whatever scene draws them
    vLocal = p.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTerrain;
  uniform vec2 uTexSize;
  uniform vec2 uPixelOrigin;
  uniform float uPixelsPerMeter;
  uniform float uEncoding;
  uniform float uLevel;
  uniform float uOpacity;
  uniform float uMetersPerScreenPixel;
  uniform vec3 uShallow;
  uniform vec3 uDeep;

  // the look
  uniform float uWaveHeight;
  uniform float uWaveLength;
  uniform float uShoreWidth;
  uniform float uDepthScale;
  uniform vec2 uFlowDir;   // unit, scene xz
  uniform float uFlowSpeed;
  // the clocks, advanced in JS so a changed speed never jumps the pattern
  uniform float uWaveTime; // seconds of wave travel
  uniform float uFlowTime; // seconds of current
  uniform vec2 uDrift;     // metres the pattern has drifted with the current
  #ifdef RIPPLES
    uniform sampler2D uRipple;
    uniform vec2 uRippleOrigin; // scene-local metres of the field's corner
    uniform float uRippleSize;  // metres per side
    uniform vec3 uEye;          // camera: local x, altitude, local z
    uniform float uRippleGain;  // slope multiplier for the simulated ripples
    uniform float uSkyMirror;   // sky share mirrored even when looking down
    uniform vec3 uWaterColor;
    uniform float uLuminosity;
    uniform float uRoughness;   // 0 to 0.6
    uniform float uWaterOpacity;
    uniform vec3 uSkyZenith;
    uniform vec3 uSkyHorizon;
    uniform vec3 uCloudColor;
    uniform float uCloudCover;
    uniform float uCloudTime;   // seconds, the clouds drift
    uniform vec3 uSunDir;       // unit: local x east, up, local z south
    uniform vec3 uSunColor;
  #endif

  varying vec2 vLocal;
  #ifdef MODEL_SURFACE
    varying float vSurface;
    varying float vWet;
  #endif

  const float TAU = 6.28318530718;
  const float GRAVITY = 9.81;
  const vec3 LIGHT = vec3(${LIGHT_DIRECTION.toArray().map((v) => v.toFixed(5)).join(", ")});
  const vec3 HALF = vec3(${HALF_VECTOR.toArray().map((v) => v.toFixed(5)).join(", ")});
  const float GLINT_FLAT = ${Math.pow(HALF_VECTOR.y, GLINT_EXPONENT).toFixed(6)};

  // one deep-water wave train: adds its slope to \`grad\`
  void wave(vec2 p, vec2 dir, float waveLen, float steepness, float t, inout vec2 grad) {
    float k = TAU / waveLen;
    float omega = sqrt(GRAVITY * k);
    // a slow bend along the crest, so the fronts curve instead of ruling the
    // surface into a hatch of straight lines
    float bend = 0.9 * sin(0.13 * k * dot(vec2(-dir.y, dir.x), p));
    float phase = k * dot(dir, p) - omega * t + bend;
    // amplitude is steepness * wavelength, so the slope is steepness * TAU
    grad += dir * (steepness * TAU * cos(phase));
  }

  // the channel bytes back out of the normalised sample
  float decode(vec3 c) {
    vec3 b = floor(c * 255.0 + 0.5);
    if (uEncoding > 0.5) {
      return -10000.0 + (b.r * 65536.0 + b.g * 256.0 + b.b) * 0.1;
    }
    return b.r * 256.0 + b.g + b.b / 256.0 - 32768.0;
  }

  float texel(vec2 ij) {
    return decode(texture2D(uTerrain, (ij + 0.5) / uTexSize).rgb);
  }

  #ifdef RIPPLES
    // value noise for the clouds the water mirrors
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 5; i++) {
        v += a * vnoise(p);
        p = p * 2.03 + vec2(1.7, 9.2);
        a *= 0.5;
      }
      return v;
    }
  #endif

  void main() {
    #ifdef MODEL_SURFACE
      // where the model is dry, past the middle of a shoreline triangle
      if (vWet < 0.5) {
        discard;
      }
      float level = vSurface;
    #else
      float level = uLevel;
    #endif

    vec2 p = uPixelOrigin + vLocal * uPixelsPerMeter;
    if (p.x < 0.5 || p.y < 0.5 || p.x > uTexSize.x - 0.5 || p.y > uTexSize.y - 0.5) {
      discard;
    }

    // bilinear by hand: the texture is NEAREST because filtering encoded
    // bytes would mix a red step of 256 m into the answer
    vec2 pf = p - 0.5;
    vec2 i = floor(pf);
    vec2 f = pf - i;
    float h00 = texel(i);
    float h10 = texel(i + vec2(1.0, 0.0));
    float h01 = texel(i + vec2(0.0, 1.0));
    float h11 = texel(i + vec2(1.0, 1.0));
    if (min(min(h00, h10), min(h01, h11)) < ${NO_DATA_BELOW.toFixed(1)}) {
      discard;
    }
    float ground = mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);

    float depth = level - ground;
    if (depth <= 0.0) {
      discard;
    }

    float deepness = 1.0 - exp(-depth / uDepthScale);
    vec3 color = mix(uShallow, uDeep, deepness);
    #ifdef RIPPLES
      color = uWaterColor * (0.25 + 2.0 * uLuminosity) * mix(1.3, 0.8, deepness);
    #endif

    // the pattern rides on the current: sample it upstream of here
    vec2 q = vLocal - uDrift;

    // wave trains lean a little into the current, so a flow reads as fronts
    // across it without all three trains collapsing into one set of stripes.
    // The mix stays well under half, so it cannot cancel a train to zero.
    float lean = clamp(uFlowSpeed / 4.0, 0.0, 0.25);
    vec2 d0 = normalize(mix(vec2(0.80, 0.60), uFlowDir, lean));
    vec2 d1 = normalize(mix(vec2(-0.55, 0.83), uFlowDir, lean));
    vec2 d2 = normalize(mix(vec2(0.20, -0.98), uFlowDir, lean));

    // a wave shorter than two screen pixels would alias into noise, so each
    // family fades out before its length gets there
    float fineWeight = 1.0 - smoothstep(uWaveLength / 6.0, uWaveLength / 2.0, uMetersPerScreenPixel);
    float swellLength = uWaveLength * 7.0;
    float swellWeight = 1.0 - smoothstep(swellLength / 6.0, swellLength / 2.0, uMetersPerScreenPixel);

    // amplitude as a share of wavelength: 2 % at full height, a gentle chop
    float steep = uWaveHeight * 0.02;
    vec2 grad = vec2(0.0);
    if (fineWeight > 0.0) {
      vec2 g = vec2(0.0);
      wave(q, d0, uWaveLength, steep, uWaveTime, g);
      wave(q, d1, uWaveLength * 0.62, steep, uWaveTime + 1.7, g);
      wave(q, d2, uWaveLength * 0.41, steep, uWaveTime + 3.1, g);
      grad += g * fineWeight;
    }
    if (swellWeight > 0.0) {
      vec2 g = vec2(0.0);
      wave(q, vec2(0.71, 0.71), swellLength, steep * 0.3, uWaveTime * 0.6, g);
      wave(q, vec2(-0.35, 0.94), swellLength * 0.7, steep * 0.3, uWaveTime * 0.6 + 2.3, g);
      grad += g * swellWeight;
    }
    #ifdef RIPPLES
      // the simulated ripples: slope from the height field, faded out where
      // a texel gets smaller than a few screen pixels and at the field's edge
      vec2 ruv = (vLocal - uRippleOrigin) / uRippleSize;
      if (ruv.x > 0.0 && ruv.y > 0.0 && ruv.x < 1.0 && ruv.y < 1.0) {
        float texelM = uRippleSize / ${RIPPLE_RESOLUTION.toFixed(1)};
        vec2 du = vec2(1.0 / ${RIPPLE_RESOLUTION.toFixed(1)}, 0.0);
        float hx = texture2D(uRipple, ruv + du.xy).r - texture2D(uRipple, ruv - du.xy).r;
        float hz = texture2D(uRipple, ruv + du.yx).r - texture2D(uRipple, ruv - du.yx).r;
        vec2 rippleGrad = vec2(hx, hz) / (2.0 * texelM);
        float pixelM = length(fwidth(vLocal));
        float detail = 1.0 - smoothstep(texelM * 3.0, texelM * 12.0, pixelM);
        vec2 rim = min(ruv, 1.0 - ruv);
        float inside = smoothstep(0.0, 0.15, min(rim.x, rim.y));
        grad += rippleGrad * uRippleGain * detail * inside;
      }
    #endif
    vec3 normal = normalize(vec3(-grad.x, 1.0, -grad.y));

    // slope shading: the side facing the sun a little brighter, the other a
    // little darker, nothing on a flat surface
    float shade = dot(normal, LIGHT) - LIGHT.y;
    color *= 1.0 + shade * 0.5;

    // glints: the slope that mirrors the sun into the eye; zero when flat
    float glint = max(pow(max(dot(normal, HALF), 0.0), ${GLINT_EXPONENT.toFixed(1)}) - GLINT_FLAT, 0.0);
    color += glint * 0.5;

    // how much of the sky the surface mirrors (Fresnel); 0 without ripples
    float mirror = 0.0;
    float sunGlow = 0.0;
    #ifdef RIPPLES
      vec3 toEye = normalize(uEye - vec3(vLocal.x, level, vLocal.y));
      float facing = max(dot(normal, toEye), 0.0);
      mirror = uSkyMirror + (1.0 - uSkyMirror) * pow(1.0 - facing, 5.0);
      vec3 bounce = reflect(-toEye, normal);
      float up = max(bounce.y, 0.0);
      vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(up, 0.6));
      // clouds on a sheet overhead: the mirrored direction cut with it, so
      // they flatten towards the horizon and the ripples bend them
      vec2 sheet = bounce.xz / (up + 0.12) * 1.2 +
        vec2(uCloudTime * 0.02, uCloudTime * 0.008);
      float cloud = smoothstep(
        1.0 - uCloudCover - 0.1,
        1.0 - uCloudCover + 0.35,
        fbm(sheet)
      ) * smoothstep(0.0, 0.15, up);
      sky = mix(sky, uCloudColor, cloud);
      float rough = clamp(uRoughness / 0.6, 0.0, 1.0);
      sunGlow = pow(max(dot(bounce, uSunDir), 0.0), mix(900.0, 30.0, rough)) *
        mix(1.5, 0.4, rough) * (1.0 - cloud * 0.8);
      color = mix(color, sky, mirror) + uSunColor * sunGlow;
    #endif

    // faint streaks along the current, so its direction can be read
    if (uFlowSpeed > 0.0) {
      vec2 across = vec2(-uFlowDir.y, uFlowDir.x);
      float kAcross = TAU / (uWaveLength * 1.6);
      float kAlong = kAcross * 0.12;
      float along = dot(uFlowDir, q);
      float streaks =
        sin(dot(across, q) * kAcross + 2.0 * sin(along * kAlong * 2.3)) *
        sin(along * kAlong + 0.8 * sin(dot(across, q) * kAcross * 0.37));
      color += streaks * clamp(uFlowSpeed / 1.5, 0.0, 1.0) * 0.03 * fineWeight;
    }

    // a light band on the shoreline, broken up so it does not read as a
    // contour line
    float foam = 0.0;
    if (uShoreWidth > 0.0) {
      float band = 1.0 - smoothstep(0.0, uShoreWidth, depth);
      float ft = uWaveTime + uFlowTime;
      float noise = 0.5 + 0.5 *
        sin(dot(vLocal, vec2(2.1, 1.7)) + ft * 1.3) *
        sin(dot(vLocal, vec2(-1.3, 2.9)) - ft * 0.9);
      foam = band * (0.45 + 0.55 * noise);
    }
    color = mix(color, vec3(0.96, 0.98, 1.0), foam * 0.5);

    // dense enough to read as water even where it is shallow, light enough
    // that kerbs and road markings still show through;
    // the very edge is feathered so the shoreline is not a jagged texel stair
    float edge = smoothstep(0.0, 0.15, depth);
    #ifdef MODEL_SURFACE
      edge *= smoothstep(0.5, 0.6, vWet);
    #endif
    float alpha = mix(0.62, 0.78, deepness) + glint * 0.3 + foam * 0.15;
    alpha = min(alpha, 0.85);
    #ifdef RIPPLES
      alpha = clamp(mix(uWaterOpacity, 0.97, mirror) + sunGlow, 0.0, 1.0);
    #endif
    alpha *= edge * uOpacity;
    gl_FragColor = vec4(color, alpha);
  }
`;

const ROTATION_X = new THREE.Matrix4().makeRotationAxis(
  new THREE.Vector3(1, 0, 0),
  Math.PI / 2
);

export const createFloodLayer = (options: FloodLayerOptions): FloodLayerHandle => {
  const {
    map,
    terrain,
    beforeId,
    animate = true,
    ripples = false,
    rippleWithPointer = false,
    waterLook: initialWaterLook = WATER_LOOK_DEFAULT,
    surface,
    onPatch,
    onSurface,
    onLoadingChange,
    onError,
  } = options;
  const isModel = surface !== undefined;
  const id = options.id ?? FLOOD_LAYER_ID;

  // Scene origin: the map centre at creation, fixed for the layer's life so
  // vertex coordinates stay small and float32 keeps sub-metre precision.
  const originMerc = MercatorCoordinate.fromLngLat(map.getCenter(), 0);
  const mScale = originMerc.meterInMercatorCoordinateUnits();

  let level = options.level;
  let look = options.look;
  /** whether anything on the surface moves; nothing repaints while it does not */
  let moving = look.waveSpeed > 0 || look.flowSpeed > 0;
  let disposed = false;
  let patch: TerrainPatch | null = null;
  /** model mode: the surface triangles are in the geometry */
  let hasSoup = false;
  let surfaceLayer: SurfaceLayer | null = null;
  /** model mode: the tiles the geometry was built from, or are being loaded */
  let surfaceTilesId = "";
  let surfaceToken = 0;
  let pendingRect: TileRect | null = null;
  let loadToken = 0;
  let renderer: THREE.WebGLRenderer | null = null;
  let rendererContext: WebGLRenderingContext | WebGL2RenderingContext | null =
    null;
  let texture: THREE.CanvasTexture | null = null;
  let rafHandle = 0;
  let lastRepaint = 0;
  /** the last frame rendered, for the clocks below */
  let lastFrame = performance.now();
  /** seconds the waves have travelled; runs at `waveSpeed` */
  let waveTime = 0;
  /** seconds the current has run; runs at `flowSpeed` */
  let flowTime = 0;
  /** metres the pattern has drifted with the current */
  const drift = new THREE.Vector2(0, 0);
  /** where the current points, unit, scene xz */
  const flowDir = new THREE.Vector2(0, -1);

  const camera = new THREE.Camera();
  const scene = new THREE.Scene();

  const uniforms = {
    uTerrain: { value: null as THREE.Texture | null },
    uTexSize: { value: new THREE.Vector2(1, 1) },
    uPixelOrigin: { value: new THREE.Vector2(0, 0) },
    uPixelsPerMeter: { value: 1 },
    uEncoding: { value: terrain.encoding === "mapbox" ? 1 : 0 },
    uLevel: { value: level },
    uOpacity: { value: options.opacity },
    uMetersPerScreenPixel: { value: 1 },
    // three keeps colours linear, and this shader writes them out without
    // converting back, so the uniforms carry the sRGB values the hex names
    uShallow: { value: new THREE.Color(SHALLOW_COLOR).convertLinearToSRGB() },
    uDeep: { value: new THREE.Color(DEEP_COLOR).convertLinearToSRGB() },
    uWaveHeight: { value: 0 },
    uWaveLength: { value: 1 },
    uShoreWidth: { value: 0 },
    uDepthScale: { value: 1 },
    uFlowDir: { value: flowDir },
    uFlowSpeed: { value: 0 },
    uWaveTime: { value: 0 },
    uFlowTime: { value: 0 },
    uDrift: { value: drift },
    uHeightScale: { value: 0 },
    uRipple: { value: null as THREE.Texture | null },
    uRippleOrigin: { value: new THREE.Vector2() },
    uRippleSize: { value: 1 },
    uEye: { value: new THREE.Vector3() },
    uRippleGain: { value: 1 },
    uSkyMirror: { value: 0 },
    uWaterColor: { value: new THREE.Color() },
    uLuminosity: { value: 0 },
    uRoughness: { value: 0 },
    uWaterOpacity: { value: 0 },
    uSkyZenith: { value: new THREE.Color() },
    uSkyHorizon: { value: new THREE.Color() },
    uCloudColor: { value: new THREE.Color() },
    uCloudCover: { value: 0 },
    uCloudTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
  };

  /** with `ripples`: the height field, the pointer and the pole that stir it */
  const sim: RippleSim | null = ripples && createRippleSim ? createRippleSim() : null;
  if (sim) {
    uniforms.uRippleOrigin.value = sim.origin;
    uniforms.uRippleSize.value = sim.sizeMeters;
  }
  /** the pointer on the water, scene-local metres, and when it was there */
  const pointer = { x: 0, z: 0, at: -Infinity, lastDrop: -Infinity };
  /** the pole, scene-local metres */
  let pole: { x: number; z: number } | null = null;
  /** drops of the restlessness owed to the next frame */
  let unrestBudget = 0;
  /** rain drops owed to the next frame */
  let rainBudget = 0;
  /** seconds to the next bigger drop whose ring can be followed */
  let nextRing = 0;

  const toLocal = (lngLat: { lng: number; lat: number }) => {
    const m = MercatorCoordinate.fromLngLat(lngLat, 0);
    return { x: (m.x - originMerc.x) / mScale, z: (m.y - originMerc.y) / mScale };
  };

  /**
   * The model's water level near a point: the nearest wet corner of the
   * loaded triangles within 30 m. The flat level without a model surface.
   */
  const levelNear = (x: number, z: number): number | null => {
    if (!isModel) return level;
    const positions = soupGeometry.getAttribute("position");
    const surfaceLevels = soupGeometry.getAttribute("aSurface");
    const wetness = soupGeometry.getAttribute("aWet");
    if (!positions || !surfaceLevels || !wetness) return null;
    const xyz = positions.array;
    const levels = surfaceLevels.array;
    const wet = wetness.array;
    let best = 900;
    let found: number | null = null;
    for (let v = 0; v < levels.length; v++) {
      if (wet[v] < 0.5) continue;
      const dx = xyz[v * 3] - x;
      const dz = xyz[v * 3 + 2] - z;
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        found = levels[v];
      }
    }
    return found;
  };

  /**
   * Where the pointer meets the water, not the ground under it: in a steep
   * view the two lie metres apart. The ray from the camera through the
   * ground point is cut at the water level there, twice to settle the level.
   */
  const pointerOnWater = (lngLat: { lng: number; lat: number }) => {
    const ground = map.queryTerrainElevation(lngLat) ?? 0;
    const eye = toLocal(map.transform.getCameraLngLat());
    const eyeAltitude = map.transform.getCameraAltitude();
    const target = toLocal(lngLat);
    let hit = target;
    for (let k = 0; k < 2; k++) {
      const waterLevel = levelNear(hit.x, hit.z);
      if (waterLevel === null || waterLevel <= ground) return null;
      if (eyeAltitude <= waterLevel) return null;
      const t = (eyeAltitude - waterLevel) / (eyeAltitude - ground);
      hit = {
        x: eye.x + (target.x - eye.x) * t,
        z: eye.z + (target.z - eye.z) * t,
      };
    }
    return hit;
  };

  const onPointerMove = (event: MapMouseEvent): void => {
    if (!sim || !mesh.visible) return;
    // a drag moves the map, not the water
    if (event.originalEvent.buttons !== 0) return;
    const now = performance.now();
    if (now - pointer.lastDrop < 16) return;
    const hit = pointerOnWater(event.lngLat);
    if (!hit) return;
    const recent = pointer.at > now - 200;
    const seconds = Math.max(0.016, (now - pointer.lastDrop) / 1000);
    const distance = recent
      ? Math.hypot(hit.x - pointer.x, hit.z - pointer.z)
      : 0;
    const speed = distance / seconds;
    // a faster stroke makes a wider, higher wake, as in the demo
    const radius = Math.min(0.45, 0.22 + speed * 0.03);
    const strength = Math.min(0.012, 0.004 + speed * 0.0015);
    // drops close enough along the path to merge into one wake instead of
    // a row of separate rings; a short step gets a weaker drop, so the wake
    // does not depend on how often the browser reports the pointer
    const spacing = radius * 0.4;
    const count = recent ? Math.max(1, Math.ceil(distance / spacing)) : 1;
    const share = recent ? Math.min(1, distance / count / spacing) : 1;
    for (let i = 1; i <= count; i++) {
      const t = recent ? i / count : 1;
      sim.drop(
        pointer.x + (hit.x - pointer.x) * t,
        pointer.z + (hit.z - pointer.z) * t,
        radius,
        strength * share
      );
    }
    pointer.x = hit.x;
    pointer.z = hit.z;
    pointer.at = now;
    pointer.lastDrop = now;
    map.triggerRepaint();
  };

  /**
   * The field follows the pointer while it stirs, else the near part of the
   * view: the ground below the screen's middle, where ripples are big
   * enough to see. Further off they fade out anyway.
   */
  const followTarget = () => {
    if (performance.now() - pointer.at < 3000) return pointer;
    const canvas = map.getCanvas();
    return toLocal(
      map.unproject([canvas.clientWidth / 2, canvas.clientHeight * 0.7])
    );
  };

  /**
   * The water never rests: many weak drops all over the field, rising and
   * sinking, whose rings cross into an irregular chop, and now and then a
   * bigger one whose ring can be followed as it spreads.
   */
  const randomDrops = (seconds: number) => {
    if (!sim) return;
    const size = sim.sizeMeters;
    const anywhere = () => ({
      x: sim.origin.x + size * (0.05 + 0.9 * Math.random()),
      z: sim.origin.y + size * (0.05 + 0.9 * Math.random()),
    });
    const { unrest, unrestStrength, ringEvery, rain } = waterLook;
    // a stalled frame catches up a quarter second at most
    unrestBudget = Math.min(unrest * 0.25 + 1, unrestBudget + seconds * unrest);
    while (unrestBudget >= 1) {
      unrestBudget -= 1;
      const { x, z } = anywhere();
      const sign = Math.random() < 0.5 ? -1 : 1;
      sim.drop(
        x,
        z,
        0.25 + Math.random() * 0.35,
        sign * unrestStrength * (0.4 + 0.6 * Math.random())
      );
    }
    // rain: small, sharp dents, each one a tiny ring
    rainBudget = Math.min(rain * 0.25 + 1, rainBudget + seconds * rain);
    while (rainBudget >= 1) {
      rainBudget -= 1;
      const { x, z } = anywhere();
      sim.drop(x, z, 0.14 + Math.random() * 0.08, -(0.006 + Math.random() * 0.008));
    }
    if (ringEvery <= 0) return;
    nextRing -= seconds;
    if (nextRing > 0) return;
    nextRing = ringEvery * (0.6 + 0.8 * Math.random());
    const { x, z } = anywhere();
    sim.drop(x, z, 0.35, 0.03);
  };

  /** the water look into its uniforms */
  const applyWaterLook = (next: WaterLook): void => {
    waterLook = next;
    const sky = WATER_SKIES[next.sky] ?? WATER_SKIES.sky;
    uniforms.uWaterColor.value.set(next.color);
    uniforms.uLuminosity.value = next.luminosity;
    uniforms.uRoughness.value = next.roughness;
    uniforms.uWaterOpacity.value = next.opacity;
    uniforms.uSkyMirror.value = next.mirror;
    uniforms.uRippleGain.value = next.rippleGain;
    uniforms.uSkyZenith.value.setRGB(...sky.zenith);
    uniforms.uSkyHorizon.value.setRGB(...sky.horizon);
    uniforms.uCloudColor.value.setRGB(...sky.clouds);
    uniforms.uSunColor.value.setRGB(...sky.sun);
    uniforms.uCloudCover.value = next.clouds;
    sim?.setViscosity(next.viscosity);
    // scene-local frame: x east, y up, z south
    const az = (next.sunAzimuth * Math.PI) / 180;
    const el = (next.sunElevation * Math.PI) / 180;
    uniforms.uSunDir.value
      .set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
      .normalize();
  };
  let waterLook = initialWaterLook;
  applyWaterLook(initialWaterLook);

  /** the look into its uniforms; the clocks keep running from where they are */
  const applyLook = (next: FloodLook): void => {
    look = next;
    uniforms.uWaveHeight.value = next.waveHeight;
    uniforms.uWaveLength.value = Math.max(0.5, next.waveLength);
    uniforms.uShoreWidth.value = Math.max(0, next.shoreWidth);
    uniforms.uDepthScale.value = Math.max(0.1, next.depthScale);
    // compass degrees, 0 north, clockwise; scene x is east and scene z south
    const radians = (next.flowDirection * Math.PI) / 180;
    flowDir.set(Math.sin(radians), -Math.cos(radians));
    uniforms.uFlowSpeed.value = Math.max(0, next.flowSpeed);
    moving = next.waveSpeed > 0 || next.flowSpeed > 0;
  };
  applyLook(look);

  const material = new THREE.ShaderMaterial({
    defines: {
      ...(isModel ? { MODEL_SURFACE: "" } : {}),
      ...(sim ? { RIPPLES: "" } : {}),
    },
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(12);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);

  /** model mode: the wet triangles of the surface tiles, rebuilt as the view moves */
  const soupGeometry = new THREE.BufferGeometry();

  const mesh = new THREE.Mesh(isModel ? soupGeometry : geometry, material);
  // the camera's projection is MapLibre's, and three's bounding-sphere test
  // does not understand it
  mesh.frustumCulled = false;
  mesh.visible = false;
  /** the mesh's parent: identity in the own scene, placed by the shared one */
  const root = new THREE.Group();
  root.name = id;
  root.add(mesh);
  scene.add(root);

  /**
   * Where the quad sits vertically. With MapLibre terrain on, the basemap is
   * draped at its true height and the water has to be at its own; without it
   * the basemap is flat at zero and so is the water. A standalone mesh keeps
   * its true heights but is lowered until its ground meets the map plane, and
   * the water goes down with it. Either way the shoreline comes from the
   * shader, not from this.
   */
  const updateHeight = (): void => {
    const mapTerrain = map.getTerrain();
    const standalone = !mapTerrain && hasStandaloneTerrain(map);
    const scale = mapTerrain ? mapTerrain.exaggeration ?? 1 : standalone ? 1 : 0;
    const plane = standalone ? getMapPlaneHeight(map) : 0;
    // the model's vertices carry their own level; the flat quad is moved whole
    const y = (isModel ? 0 : level * scale) - plane;
    if (uniforms.uHeightScale.value === scale && mesh.position.y === y) return;
    uniforms.uHeightScale.value = scale;
    mesh.position.y = y;
    mesh.updateMatrixWorld();
  };

  /** the ground is needed for both; model mode also waits for its triangles */
  const updateVisibility = (): void => {
    mesh.visible = Boolean(patch?.hasData) && (!isModel || hasSoup);
  };

  const applyPatch = (next: TerrainPatch): void => {
    texture?.dispose();
    texture = new THREE.CanvasTexture(next.canvas);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.colorSpace = THREE.NoColorSpace;
    texture.needsUpdate = true;
    uniforms.uTerrain.value = texture;

    const n = 2 ** next.zoom;
    const pixelsPerMercator = n * next.tileSize;
    uniforms.uTexSize.value.set(
      next.cols * next.tileSize,
      next.rows * next.tileSize
    );
    uniforms.uPixelsPerMeter.value = mScale * pixelsPerMercator;
    uniforms.uPixelOrigin.value.set(
      originMerc.x * pixelsPerMercator - next.x0 * next.tileSize,
      originMerc.y * pixelsPerMercator - next.y0 * next.tileSize
    );

    // the quad covers the patch exactly, in scene-local metres
    const west = (next.x0 / n - originMerc.x) / mScale;
    const east = ((next.x0 + next.cols) / n - originMerc.x) / mScale;
    const north = (next.y0 / n - originMerc.y) / mScale;
    const south = ((next.y0 + next.rows) / n - originMerc.y) / mScale;
    positions.set([
      west, 0, north,
      east, 0, north,
      east, 0, south,
      west, 0, south,
    ]);
    geometry.attributes.position.needsUpdate = true;

    patch = next;
    updateVisibility();
    map.triggerRepaint();
  };

  const applySoup = (
    tiles: { key: SurfaceTileKey; tile: QuantizedMeshTile | null }[]
  ): void => {
    const soup = buildSurfaceSoup(
      tiles.flatMap(({ key, tile }) => (tile ? [{ key, tile }] : [])),
      originMerc,
      mScale
    );
    soupGeometry.setAttribute("position", new THREE.BufferAttribute(soup.positions, 3));
    soupGeometry.setAttribute("aSurface", new THREE.BufferAttribute(soup.surface, 1));
    soupGeometry.setAttribute("aWet", new THREE.BufferAttribute(soup.wet, 1));
    hasSoup = soup.surface.length > 0;
    updateVisibility();
    onSurface?.({
      minLevel: soup.minLevel,
      maxLevel: soup.maxLevel,
      hasWater: hasSoup,
    });
    map.triggerRepaint();
  };

  /**
   * Model mode: load the surface tiles of the current view and rebuild the
   * triangles once all of them are in. The old triangles stay up meanwhile;
   * a load overtaken by a newer one is dropped.
   */
  const ensureSurface = async (): Promise<void> => {
    if (disposed || !surface) return;
    try {
      surfaceLayer ??= await loadSurfaceLayer(surface);
      if (disposed) return;
      const keys = surfaceTilesForView(map, surfaceLayer);
      const id = keys.map(surfaceTileId).join(",");
      if (id === surfaceTilesId) return;
      surfaceTilesId = id;
      const token = ++surfaceToken;
      const layerForLoad = surfaceLayer;
      const tiles = await Promise.all(
        keys.map((key) =>
          loadSurfaceTile(layerForLoad, key)
            .then((tile) => ({ key, tile }))
            .catch((error: unknown) => {
              onError?.(error);
              return { key, tile: null };
            })
        )
      );
      if (disposed || token !== surfaceToken) return;
      applySoup(tiles);
    } catch (error) {
      // the next move tries again
      surfaceTilesId = "";
      if (!disposed) onError?.(error);
    }
  };

  const onMoveEnd = (): void => {
    ensurePatch();
    void ensureSurface();
  };

  /**
   * Load the patch for the current view unless the one on screen still covers
   * it. The old patch stays up while the new one loads; a load overtaken by a
   * newer request is dropped when it lands.
   */
  const ensurePatch = (): void => {
    if (disposed) return;
    const rect = tileRectForView(map, terrain);
    if (patch && patchCovers(patch, rect)) return;
    if (pendingRect && sameRect(pendingRect, rect)) return;

    pendingRect = rect;
    const token = ++loadToken;
    onLoadingChange?.(true);
    loadTerrainPatch(terrain, rect, onError)
      .then((next) => {
        if (disposed || token !== loadToken) return;
        applyPatch(next);
        onPatch?.({
          minHeight: next.minHeight,
          maxHeight: next.maxHeight,
          hasData: next.hasData,
        });
      })
      .catch((error: unknown) => {
        if (!disposed) onError?.(error);
      })
      .finally(() => {
        if (token !== loadToken) return;
        pendingRect = null;
        if (!disposed) onLoadingChange?.(false);
      });
  };

  /** the clocks and the pixel scale, once per drawn frame whoever draws it */
  const advanceFrame = (frameRenderer: THREE.WebGLRenderer | null): void => {
    // the mesh refines its ground reference while finer tiles arrive
    updateHeight();
    // advance the clocks by real time, each at its own speed; a long gap
    // (a hidden tab) is capped so the pattern does not leap
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    waveTime += dt * look.waveSpeed;
    flowTime += dt * look.flowSpeed;
    drift.addScaledVector(flowDir, dt * look.flowSpeed);
    uniforms.uWaveTime.value = waveTime;
    uniforms.uCloudTime.value = performance.now() / 1000;
    uniforms.uFlowTime.value = flowTime;

    if (sim && frameRenderer) {
      const target = followTarget();
      sim.follow(target.x, target.z, 0.25);
      randomDrops(dt);
      sim.advance(frameRenderer, dt);
      uniforms.uRipple.value = sim.texture();
      const eye = toLocal(map.transform.getCameraLngLat());
      uniforms.uEye.value.set(eye.x, map.transform.getCameraAltitude(), eye.z);
    }

    // 512 px tiles: the world is 512 * 2^zoom css pixels wide
    uniforms.uMetersPerScreenPixel.value =
      1 / (512 * 2 ** map.getZoom()) / mScale;
  };

  const originLngLat = originMerc.toLngLat();
  /**
   * The water inside the shared scene. The scene places the root at the
   * origin and scales it from metres to its own units; the mesh below keeps
   * the same local metres as in the own layer.
   */
  const runtime: SharedThreeSceneRuntime = {
    id,
    originLngLat: [originLngLat.lng, originLngLat.lat],
    root,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    renderAsOverlay: true,
    update: () => {
      if (mesh.visible) advanceFrame(sharedHost?.getRenderer() ?? null);
    },
    // the shared scene disposes its runtimes when it goes; the water's
    // resources belong to this layer and go with `destroy`
    dispose: () => undefined,
  };

  /** the shared scene the water is drawn in, if any */
  let sharedHost: SharedThreeSceneLayer | undefined;

  /** move the water to the shared scene when there is one, back when it went */
  const syncHost = (): void => {
    if (disposed) return;
    const next = getSharedThreeSceneLayer(map);
    if (next === sharedHost && (!next || next.hasRuntime(id))) return;
    if (sharedHost?.hasRuntime(id)) sharedHost.removeRuntime(id);
    sharedHost = next;
    if (next) {
      next.addRuntime(runtime);
    } else {
      root.position.set(0, 0, 0);
      root.scale.setScalar(1);
      root.updateMatrixWorld(true);
      scene.add(root);
    }
    map.triggerRepaint();
  };

  const layer: CustomLayerInterface = {
    id,
    type: "custom",
    renderingMode: "3d",

    onAdd(
      _map: MaplibreMap,
      gl: WebGLRenderingContext | WebGL2RenderingContext
    ) {
      // a style rebuild takes the layer off and puts it back; the renderer is
      // tied to the context, so it is only rebuilt when that changed
      if (!renderer || rendererContext !== gl) {
        renderer?.dispose();
        renderer = new THREE.WebGLRenderer({
          canvas: map.getCanvas(),
          context: gl,
          antialias: true,
        });
        renderer.autoClear = false;
        rendererContext = gl;
      }
    },

    render(
      gl: WebGLRenderingContext | WebGL2RenderingContext,
      renderOptions: CustomRenderMethodInput
    ) {
      syncHost();
      // the shared scene draws the water, after its own content
      if (sharedHost) return;
      if (!renderer || !patch || !mesh.visible) return;
      advanceFrame(renderer);

      const m = new THREE.Matrix4().fromArray(
        renderOptions.defaultProjectionData.mainMatrix as unknown as number[]
      );
      const l = new THREE.Matrix4()
        .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
        .scale(new THREE.Vector3(mScale, -mScale, mScale))
        .multiply(ROTATION_X);
      camera.projectionMatrix = m.multiply(l);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

      // three's resetState drops the depth range MapLibre set for 3D layers;
      // hand it back so later layers test against the same depth space
      const savedDepthRange = gl.getParameter(gl.DEPTH_RANGE) as Float32Array;
      renderer.resetState();
      renderer.render(scene, camera);
      gl.depthRange(savedDepthRange[0], savedDepthRange[1]);
    },

    onRemove() {
      renderer?.dispose();
      renderer = null;
      rendererContext = null;
    },
  };

  /**
   * Where the water belongs in the style's order: under `beforeId` when the
   * route named one and that layer exists, on top otherwise. The host keeps
   * appending layers after the water is attached (its basemap once the style
   * has loaded, then whatever the visitor adds), and each of those lands
   * above the water. An opaque basemap raster above the water hides it
   * completely, so every style change puts the water back where it belongs.
   * `moveLayer` fires `styledata` again; the position check makes that second
   * pass a no-op rather than a loop.
   *
   * The shared three.js scene keeps itself last, so "on top" means right
   * under it while it is there. Moving to the very end would make the two
   * layers swap places on every `styledata`, which keeps the style dirty for
   * good: the map never reports `loaded` or `idle` again.
   */
  const ensureOrder = (): void => {
    if (disposed || !map.getStyle() || !map.getLayer(id)) return;
    const order = map.getLayersOrder();
    const at = order.indexOf(id);
    const sharedId = getSharedThreeSceneLayer(map)?.id;
    const ceilingId =
      beforeId && map.getLayer(beforeId)
        ? beforeId
        : sharedId && map.getLayer(sharedId)
          ? sharedId
          : undefined;
    if (ceilingId) {
      const target = order.indexOf(ceilingId);
      if (at !== target - 1) map.moveLayer(id, ceilingId);
    } else if (at !== order.length - 1) {
      map.moveLayer(id);
    }
  };

  /** idempotent, and safe from `styledata`: a basemap swap drops custom layers */
  const attach = (): void => {
    if (disposed || !map.getStyle()) return;
    if (map.getLayer(id)) {
      ensureOrder();
      return;
    }
    try {
      map.addLayer(layer, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
    } catch (error) {
      // the style is still loading; `styledata` brings us back here
      console.warn("[FLOOD] could not attach the water layer yet", error);
    }
  };

  const onStyleData = (): void => {
    attach();
    syncHost();
  };

  const tick = (now: number): void => {
    if (disposed) return;
    if (
      mesh.visible &&
      (moving || sim !== null) &&
      now - lastRepaint >= 1000 / ANIMATION_FPS
    ) {
      lastRepaint = now;
      map.triggerRepaint();
    }
    rafHandle = requestAnimationFrame(tick);
  };

  updateHeight();
  attach();
  syncHost();
  map.on("styledata", onStyleData);
  map.on("moveend", onMoveEnd);
  map.on("terrain", updateHeight);
  if (sim && rippleWithPointer) map.on("mousemove", onPointerMove);
  onMoveEnd();
  if (animate) {
    rafHandle = requestAnimationFrame(tick);
  }

  return {
    setLevel: (next: number) => {
      if (disposed || level === next) return;
      level = next;
      uniforms.uLevel.value = next;
      updateHeight();
      map.triggerRepaint();
    },
    setOpacity: (next: number) => {
      if (disposed) return;
      uniforms.uOpacity.value = Math.max(0, Math.min(1, next));
      map.triggerRepaint();
    },
    setLook: (next: FloodLook) => {
      if (disposed) return;
      applyLook(next);
      map.triggerRepaint();
    },
    setWaterLook: (next) => {
      if (disposed) return;
      applyWaterLook(next);
      map.triggerRepaint();
    },
    setPole: (lngLat) => {
      if (disposed || !sim) return;
      if (!lngLat) {
        pole = null;
        sim.clearObstacle();
        return;
      }
      const next = toLocal({ lng: lngLat[0], lat: lngLat[1] });
      const moved =
        !pole || Math.hypot(next.x - pole.x, next.z - pole.z) > 0.5;
      pole = next;
      sim.setObstacle(next.x, next.z, 0.2);
      if (!moved) return;
      // put in: one heave around the post
      sim.follow(next.x, next.z, 0.25);
      sim.drop(next.x, next.z, 0.7, 0.12);
      map.triggerRepaint();
    },
    destroy: () => {
      if (disposed) return;
      disposed = true;
      loadToken += 1;
      cancelAnimationFrame(rafHandle);
      map.off("styledata", onStyleData);
      map.off("moveend", onMoveEnd);
      map.off("terrain", updateHeight);
      map.off("mousemove", onPointerMove);
      sim?.dispose();
      if (sharedHost?.hasRuntime(id)) sharedHost.removeRuntime(id);
      sharedHost = undefined;
      if (map.getStyle() && map.getLayer(id)) {
        map.removeLayer(id);
      }
      texture?.dispose();
      texture = null;
      geometry.dispose();
      soupGeometry.dispose();
      material.dispose();
      renderer?.dispose();
      renderer = null;
      map.triggerRepaint();
    },
  };
};
