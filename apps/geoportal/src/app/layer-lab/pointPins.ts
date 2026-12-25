/**
 * Catalog point layers (wupp #4343). Each feature drawn with point
 * symbols at points stands as a pin: a dot on the ground at the point, a
 * stem up, and on top the layer's own symbol, icon and name, exactly as the
 * flat map draws them.
 *
 * Thorsten 18.12.: over LoD2 the flat Kita icon floats without an anchor and
 * lands on a different wall, street or roof from every angle. The stem ties
 * the symbol to its spot: it stands on the ground at the point and rises
 * through the building's roof, so the building the point lies in shows.
 *
 * Icon and name keep the layer's own look and size (Thorsten 18.12.: "the
 * same like the vector layers"): the sprite image as it is, `icon-size`,
 * `text-size`, `text-offset`, `text-anchor`, font, colour and halo from the
 * style, evaluated per feature and at the map's zoom on every frame, and
 * MapLibre's own tilt scaling (`symbol_icon.vertex.glsl`: 0.5 + 0.5 x camera
 * to centre / camera to anchor, clamped 0..4).
 *
 * Nothing is layer-specific: points come from the layers' own vector tiles
 * (`querySourceFeatures`). The 2D symbols fade to nearly zero opacity while
 * the pins stand: faded, not hidden, so their tiles keep loading and clicks
 * still find them (the trick `pointcloud-elevated-symbols-runtime.ts` uses).
 *
 * The 3D forms (Thorsten 19.12., the six ideas of the pin mockup, built in
 * `pinSolids.ts`) are real objects on the stem: as big on screen as the
 * layer's icon with MapLibre's tilt scaling, turning about the vertical
 * only, all to the camera's compass direction ("Auto") or to a fixed
 * heading. With the shadow simulation on, every pin darkens with its daylight.
 * Names hang below the icon or appear on the street sign itself.
 */
import * as THREE from "three";
import type {
  Map as MaplibreMap,
  MapGeoJSONFeature,
  Point,
  SymbolLayerSpecification,
} from "maplibre-gl";
import {
  Color,
  expression as styleExpression,
  featureFilter,
  latest as styleSpec,
  type FeatureFilter,
  type StylePropertyExpression,
  type StylePropertySpecification,
} from "@maplibre/maplibre-gl-style-spec";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import {
  isSelectableHit,
  getSharedThreeSceneLayer,
  getSharedThreeSurfaceRuntimes,
  notifySharedThreeSceneContentChanged,
  registerSharedThreeSceneRuntime,
  type SharedThreeSceneLayer,
  type SharedThreeSceneRuntime,
} from "@carma-mapping/engines/maplibre";
import { createLabOverlay, disposeTree, srgbVec } from "./labOverlay";
import { pickPin, type PinTargets } from "./pointPicking";
import { createPinOutline, markSelectedPins } from "./pointSelection";
import { SELECTION_BLUE, type PolygonSelection } from "./polygonSelection";
import { createMeshPeaks } from "./meshPeaks";
import { createGroundSampler } from "./groundSampler";
import {
  breakLines,
  createSolidKit,
  cssFont,
  isSolidForm,
  solidIcon,
  textMeasure,
  type SolidForm,
  type SolidIcon,
  type SolidName,
  type SolidPass,
} from "./pinSolids";

type LngLatPair = [number, number];

// side of the square around a point whose highest object lifts the head
const ROOF_PROBE_M = 8;
// two pieces of one feature closer than this are the same point
const SAME_POINT_M = 3;
// the ground dot sits this far above MapLibre's ground (no z-fighting)
const DOT_LIFT_M = 0.6;
// ground dot, CSS pixels at the map centre's distance
const DOT_PX = 7;
// a head never sits lower than this above the ground
const MIN_HEAD_M = 3;
/**
 * "Über Dach", flat pins: the lift that puts the label's lower edge on the
 * gap grows without bound towards a view straight down. Views closer to
 * straight down than 30° (sin 30° = 0.5) count as 30°.
 */
const MIN_BOTTOM_VIEW_SIN = 0.5;
// rebuild once MapLibre's ground under the pins moved this much
const GROUND_DRIFT_M = 1;
// new mesh tiles rebuild "Über Dach" once the tile set rests this long
const MESH_SETTLE_MS = 800;
// and at most this often
const MESH_REBUILD_GAP_MS = 2000;
const GHOST_OPACITY = 0.35;
// Bodenring, numbers of the pin mockup (`addGroundRing`): metres
const RING_INNER_M = 4.2;
const RING_OUTER_M = 6;
const RING_SEGMENTS = 48;
const RING_OPACITY = 0.95;
// the mockup mixes ring and stem 50 % with the building colour behind
const RING_GHOST_OPACITY = 0.5;
const RING_STEM_DASH_M = 3;
const RING_STEM_GAP_M = 2.5;
// Schatten: a caster copy follows its head only past these, so a resting
// camera never restarts the shadow simulation over rounding noise
const CASTER_MOVE_M = 0.01;
const CASTER_TURN_RAD = 0.005;
const CASTER_SCALE_RATIO = 0.001;
// Thorsten 19.12.: the Würfel always stands fixed. Front to the south
// (heading 180), so its top icon reads upright on a map with north up
const CUBE_YAW = 0;
// the shadow simulation's lights (shadow-light-binding.ts, shadow-controller.ts)
const SIM_SKY_LIGHT = "shadow-simulation-sky-light";
const SIM_SUN_LIGHT = "shadow-simulation-sun";
// Thorsten 19.12.: the pins (heads, stems, dots, rings, flat icons and
// labels) darken with the simulation's daylight. Light
// on an upward surface from sun and sky at full brightness: 1.5 is the sun
// about 30° high on 21 June (lab: 2.7 at midday, 0.63 at 14°, 0.2 at 6°)
const DAYLIGHT_FULL = 1.5;
// never darker than 40 % brightness on screen (a linear colour factor)
const DAYLIGHT_FLOOR = 0.4 ** 2.2;
const FALLBACK_COLOUR = "#334155";
// a label without a halo
const NO_HALO = "rgba(0,0,0,0)";
// MapLibre's tile size: the world is 512 x 2^zoom CSS px wide
const WORLD_PX_AT_ZOOM_0 = 512;
/** Not zero: a layer at zero opacity is dropped from the click hits. */
const FADED_OPACITY = 0.00001;
const FADED_PROPERTIES = ["icon-opacity", "text-opacity"] as const;
// MapLibre: the halo ends 6 SDF px out at 24 px glyphs
const MAX_HALO_PER_TEXT_PX = 6 / 24;
// labels are drawn this much finer than their size at the build's zoom
const LABEL_SUPERSAMPLE = 2;
/**
 * "Über Dach": the Aufschlag in metres holds at this map zoom (zoom 18 in
 * the address bar, which counts one higher); one zoom step out doubles it,
 * one step in halves it, as metres per screen pixel do.
 */
export const PIN_LIFT_REFERENCE_ZOOM = 17;

/** the "Über Dach" gap in metres at the map centre at a map zoom */
export const pinLiftAt = (lift: number, zoom: number) =>
  lift * 2 ** (PIN_LIFT_REFERENCE_ZOOM - zoom);

export type PinHeightMode = "roof" | "fixed";
export type PinOcclusion = "hidden" | "ghost" | "front";
/** "none": the layer's icon as it is; the rest: 3D heads (`pinSolids.ts`) */
export type PinForm = "none" | SolidForm;
export type PinNameStyle = "board" | "letters";
/**
 * 3D heads: "auto" faces the camera's compass direction, "fixed" keeps
 * `heading`; the Würfel itself stays fixed, only its name sign turns
 */
export type PinFacing = "auto" | "fixed";
/**
 * Names: "auto" as the style says (the label layer's zoom range and
 * opacity), "on" at every zoom, "off" none (Thorsten 19.12.)
 */
export type PinLabels = "auto" | "on" | "off";

export type PointPinSettings = {
  heightMode: PinHeightMode;
  /**
   * "Über Dach": gap above the highest object around the point, in metres
   * at `PIN_LIFT_REFERENCE_ZOOM` (Thorsten 18.12.: relative to the roof,
   * following the zoom, set in metres). Far out a larger gap in metres,
   * close up a smaller one.
   */
  lift: number;
  /** "Fest": metres above the ground */
  height: number;
  occlusion: PinOcclusion;
  form: PinForm;
  /** the layer's own labels on the pins */
  labels: PinLabels;
  /** 3D heads: the name as a board or as 3D letters */
  nameStyle: PinNameStyle;
  /** 3D heads: face the camera's compass direction or keep a heading */
  facing: PinFacing;
  /** "fixed": where the front faces, degrees (0 north, 90 east, 180 south) */
  heading: number;
  /**
   * Bodenring (pin mockup): a ring in the icon colour on the ground around
   * the point; where buildings stand in front, ring and stem show through
   * pale, the stem dashed.
   */
  ring: boolean;
  /**
   * Schatten (Thorsten 19.12.): the 3D heads with their name signs cast
   * shadows in the shadow simulation. Invisible copies of the heads join the
   * shared scene as casters; their shadows follow once the camera rests.
   */
  shadows: boolean;
};

export const DEFAULT_PIN_SETTINGS: PointPinSettings = {
  heightMode: "roof",
  // Thorsten 19.12.: Über Dach with 10 m Aufschlag is the standard
  lift: 10,
  height: 30,
  occlusion: "hidden",
  form: "none",
  labels: "auto",
  nameStyle: "board",
  facing: "auto",
  heading: 180,
  ring: false,
  shadows: false,
};

export type PointPinsStatus = {
  /** catalog layers in the map that place symbols at points, pins standing per layer */
  layers: Array<{ id: string; pins: number }>;
  pins: number;
  /** points left out until MapLibre's ground under them loads */
  waiting: number;
};

// ── colours ──────────────────────────────────────────────────

const toHex = (rgb: readonly number[]) =>
  `#${rgb
    .slice(0, 3)
    .map((channel) =>
      Math.round(Math.min(1, Math.max(0, channel)) * 255)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;

const colourOf = (value: unknown): string | null =>
  value instanceof Color && value.a > 0 ? toHex(value.rgb) : null;

// ── data from the vector layers ──────────────────────────────

type Expression = StylePropertyExpression;

/** one symbol layer of the style that can draw a point */
type Painter = {
  layer: SymbolLayerSpecification;
  catalogId: string;
  filter: FeatureFilter;
  minzoom: number;
  maxzoom: number;
  icon: Expression | null;
  iconSize: Expression;
  iconOpacity: Expression;
  text: Expression | null;
  textSize: Expression;
  textOffset: Expression;
  textAnchor: Expression;
  textMaxWidth: Expression;
  textLineHeight: Expression;
  textFont: Expression;
  textOpacity: Expression;
  textColour: Expression;
  haloColour: Expression;
  haloWidth: Expression;
};

/** one source + source-layer, its painters topmost first */
type Feed = {
  key: string;
  source: string;
  sourceLayer: string;
  painters: Painter[];
};

const symbolSpec = styleSpec as unknown as Record<
  string,
  Record<string, StylePropertySpecification>
>;
const layoutSpec = symbolSpec.layout_symbol;
const paintSpec = symbolSpec.paint_symbol;

const normalize = (value: unknown, spec: StylePropertySpecification) =>
  styleExpression.normalizePropertyExpression(value as never, spec);

type Subject = { type: 1; id: unknown; properties: Record<string, unknown> };

const evaluate = (
  expression: Expression,
  zoom: number,
  subject: Subject
): unknown => {
  try {
    return expression.evaluate({ zoom }, subject as never, {});
  } catch {
    return undefined;
  }
};

const numberOr = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const pairOr = (value: unknown, fallback: [number, number]): [number, number] =>
  Array.isArray(value) && value.length >= 2
    ? [numberOr(value[0], fallback[0]), numberOr(value[1], fallback[1])]
    : fallback;

type PinIcon = { name: string; size: Expression };

type PinLabel = {
  text: string;
  colour: string;
  halo: string;
  /** halo at the label's reference size, CSS px */
  haloWidth: number;
  font: string[];
  anchor: string;
  /** ems */
  maxWidth: number;
  /** ems */
  lineHeight: number;
  size: Expression;
  offset: Expression;
};

/** one pin: where, what it shows, which layer it belongs to */
type Pin = {
  // A standalone marker has no catalog feature to select.
  feature?: MapGeoJSONFeature;
  catalogId?: string;
  lng: number;
  lat: number;
  subject: Subject;
  colour: string;
  icon: PinIcon | null;
  label: PinLabel | null;
};

const textOf = (value: unknown): string | null => {
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object") {
    const sections = (value as { sections?: Array<{ text?: unknown }> })
      .sections;
    if (Array.isArray(sections)) {
      const text = sections
        .map((section) => String(section.text ?? ""))
        .join("");
      return text.trim() || null;
    }
  }
  return null;
};

const imageNameOf = (value: unknown): string | null => {
  if (typeof value === "string") return value || null;
  if (value && typeof value === "object") {
    const name = (value as { name?: unknown }).name;
    return typeof name === "string" && name ? name : null;
  }
  return null;
};

const metresBetween = (a: LngLatPair, b: LngLatPair) => {
  const dLat = (b[1] - a[1]) * 111320;
  const dLng = (b[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
};

// ── textures ─────────────────────────────────────────────────

/** a texture and its size in CSS px at icon-size 1 (icons) or reference text size (labels) */
type Sprite = { texture: THREE.Texture; width: number; height: number };

const canvasTexture = (canvas: HTMLCanvasElement) => {
  const texture = new THREE.CanvasTexture(canvas);
  // raw sRGB in, raw sRGB out: the billboard shader does no conversion
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
};

type StyleImage = {
  sdf?: boolean;
  pixelRatio?: number;
  data?: { width: number; height: number; data: Uint8Array };
};

const styleImage = (map: MaplibreMap, name: string): StyleImage | null => {
  const style = (
    map as unknown as {
      style?: {
        getImage?: (id: string) => unknown;
        imageManager?: { getImage?: (id: string) => unknown };
      };
    }
  ).style;
  const image = (style?.getImage?.(name) ??
    style?.imageManager?.getImage?.(name)) as StyleImage | undefined;
  const data = image?.data;
  if (!data?.width || !data.height || image?.sdf) return null;
  return image ?? null;
};

/** the sprite image as a canvas, its native pixels */
const imageCanvas = (image: StyleImage) => {
  const data = image.data;
  const canvas = document.createElement("canvas");
  if (!data) return canvas;
  canvas.width = data.width;
  canvas.height = data.height;
  canvas
    .getContext("2d")
    ?.putImageData(
      new ImageData(new Uint8ClampedArray(data.data), data.width, data.height),
      0,
      0
    );
  return canvas;
};

/**
 * The icon's own colour: its most frequent opaque pixel colour that is not
 * near white (the Kita icon: the flat #00A0B0 square behind the white figure).
 */
const iconColour = (image: StyleImage): string | null => {
  const pixels = image.data?.data;
  if (!pixels) return null;
  const counts = new Map<number, number>();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 200) continue;
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    if (r > 224 && g > 224 && b > 224) continue;
    const key = (r << 16) | (g << 8) | b;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = -1;
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) {
      best = key;
      bestCount = count;
    }
  }
  return best < 0 ? null : `#${best.toString(16).padStart(6, "0")}`;
};

/** the layer's icon exactly as the sprite holds it */
const iconSprite = (map: MaplibreMap, name: string): Sprite | null => {
  const image = styleImage(map, name);
  if (!image?.data) return null;
  const ratio = image.pixelRatio ?? 1;
  return {
    texture: canvasTexture(imageCanvas(image)),
    width: image.data.width / ratio,
    height: image.data.height / ratio,
  };
};

/**
 * The label as MapLibre sets it: lines broken at `text-max-width` ems into
 * lines of similar length, `text-line-height` apart, centred, halo up to
 * where MapLibre's halo ends. Size in CSS px at `size`.
 */
const labelSprite = (
  label: PinLabel,
  size: number,
  pixelRatio: number
): Sprite => {
  const halo = Math.min(label.haloWidth, size * MAX_HALO_PER_TEXT_PX);
  const scale = pixelRatio * LABEL_SUPERSAMPLE;
  const canvas = document.createElement("canvas");
  const widthOf = textMeasure(cssFont(label.font, size), size);
  const lines = breakLines(label.text, label.maxWidth * size, widthOf);
  const lineHeight = label.lineHeight * size;
  const textWidth = Math.max(...lines.map(widthOf));
  const width = Math.ceil(textWidth + 2 * halo + 2);
  const height = Math.ceil(lines.length * lineHeight + 2 * halo);
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  // resizing resets the context state
  const context = canvas.getContext("2d");
  if (context) {
    context.scale(scale, scale);
    context.font = cssFont(label.font, size);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    lines.forEach((line, index) => {
      const y = halo + lineHeight * (index + 0.5);
      if (halo > 0) {
        context.lineWidth = halo * 2;
        context.strokeStyle = label.halo;
        context.strokeText(line, width / 2, y);
      }
      context.fillStyle = label.colour;
      context.fillText(line, width / 2, y);
    });
  }
  return { texture: canvasTexture(canvas), width, height };
};

/** filled disc with a white ring: the dot on the ground */
const discTexture = (css: string) => {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    context.beginPath();
    context.arc(size / 2, size / 2, size / 2 - 7, 0, Math.PI * 2);
    context.fillStyle = css;
    context.fill();
    context.lineWidth = 6;
    context.strokeStyle = "#ffffff";
    context.stroke();
  }
  return canvasTexture(canvas);
};

/** where a label box's centre sits from its anchor point, `text-anchor` (CSS px, y down) */
const anchorShift = (
  anchor: string,
  width: number,
  height: number
): [number, number] => {
  let x = 0;
  let y = 0;
  if (anchor.includes("left")) x = width / 2;
  if (anchor.includes("right")) x = -width / 2;
  if (anchor.includes("top")) y = height / 2;
  if (anchor.includes("bottom")) y = -height / 2;
  return [x, y];
};

// ── billboards: textured quads a number of CSS pixels big ────

/**
 * Size and offset per quad in CSS px, scaled like MapLibre scales symbols in
 * a tilted view (`symbol_icon.vertex.glsl`).
 */
const BILLBOARD_VERTEX = /* glsl */ `
attribute float aSelected;
attribute vec2 aCorner;
attribute vec2 aSize;
attribute vec2 aOffset;
uniform vec2 uViewport;
uniform float uPixelRatio;
uniform float uCenterW;
varying vec2 vUv;
varying vec2 vHalfSize;
varying float vSelected;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  float ratio = clamp(0.5 + 0.5 * uCenterW / max(clip.w, 1e-6), 0.0, 4.0);
  vec2 size = aSize * ratio;
  vSelected = min(size.x, size.y) > 0.0 ? aSelected : 0.0;
  vHalfSize = 0.5 * size;
  vec2 local = aCorner * (size + 8.0 * vSelected);
  vec2 px = (aOffset * ratio + local) * uPixelRatio;
  clip.xy += px * 2.0 / uViewport * clip.w;
  gl_Position = clip;
  vUv = local / max(size, vec2(0.001)) + 0.5;
}`;

const BILLBOARD_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uSelectionBlue;
uniform float uOpacity;
uniform float uDaylight;
varying vec2 vUv;
varying vec2 vHalfSize;
varying float vSelected;
void main() {
  vec4 colour = texture2D(uMap, vUv);
  if (vSelected > 0.5) {
    // Rounded frame for the flat symbol and text-only pins.
    vec2 edge = abs(2.0 * vUv - 1.0) * vHalfSize - vHalfSize;
    float d = length(max(edge, 0.0));
    vec3 frame = mix(vec3(1.0), uSelectionBlue, smoothstep(1.0, 1.75, d));
    vec3 ink = mix(frame, colour.rgb * uDaylight, d > 0.0 ? 0.0 : colour.a);
    gl_FragColor = vec4(ink, uOpacity * (1.0 - smoothstep(3.0, 4.0, d)));
    return;
  }
  float alpha = colour.a * uOpacity;
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(colour.rgb * uDaylight, alpha);
}`;

/** uniforms every billboard shares, set once per frame */
type SharedUniforms = {
  uSelectionBlue: { value: THREE.Vector3 };
  uViewport: { value: THREE.Vector2 };
  uPixelRatio: { value: number };
  uCenterW: { value: number };
  /** the daylight on screen terms: the textures pass sRGB straight through */
  uDaylight: { value: number };
};

/** how a pass meets the depth of the mesh, buildings and ground */
type Pass = {
  depthTest: boolean;
  depthFunc: THREE.DepthModes;
  opacity: number;
};

const passesFor = (occlusion: PinOcclusion): Pass[] => {
  if (occlusion === "front") {
    return [{ depthTest: false, depthFunc: THREE.LessEqualDepth, opacity: 1 }];
  }
  const visible: Pass = {
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    opacity: 1,
  };
  if (occlusion === "hidden") return [visible];
  // the hidden part first, faint, then the visible part on top
  return [
    { depthTest: true, depthFunc: THREE.GreaterDepth, opacity: GHOST_OPACITY },
    visible,
  ];
};

/**
 * Passes of the 3D heads. They write depth, so a head hides its own back
 * and the heads behind it. "ghost": faint where buildings stand in front,
 * then the visible part. "front": first only their depth, over everything,
 * then the heads against it, so the nearest face of each head wins.
 */
const solidPassesFor = (occlusion: PinOcclusion): SolidPass[] => {
  const visible: SolidPass = {
    depthFunc: THREE.LessEqualDepth,
    depthWrite: true,
    colorWrite: true,
    opacity: 1,
  };
  if (occlusion === "hidden") return [visible];
  if (occlusion === "ghost") {
    return [
      {
        depthFunc: THREE.GreaterDepth,
        depthWrite: false,
        colorWrite: true,
        opacity: GHOST_OPACITY,
      },
      visible,
    ];
  }
  return [
    {
      depthFunc: THREE.AlwaysDepth,
      depthWrite: true,
      colorWrite: false,
      opacity: 1,
    },
    visible,
  ];
};

/** one pin's 3D head, placed, sized and turned per frame */
type SolidPin = {
  holder: THREE.Object3D;
  names: THREE.Object3D[];
  x: number;
  z: number;
  /** the stem's top */
  y: number;
  /** icon height in CSS px at a zoom */
  iconPxAt: (zoom: number) => number;
  /** label size in CSS px at a zoom, null without a name */
  namePxAt: ((zoom: number) => number) | null;
  /** icon and label size the head was built with */
  builtIconPx: number;
  builtNamePx: number;
  /** cached for the laid-out zoom */
  iconPx: number;
  nameScale: number;
  /** the head's lowest point at build, in head units (`headBottom`) */
  bottom: HeadBottom;
  /**
   * "Über Dach": how far its lowest point (the name sign, without names the
   * head's own bottom) reaches below the stem's top, in head units at the
   * laid-out zoom
   */
  drop: number;
};

/**
 * A 3D head's lowest point in head units, the head standing on its origin:
 * the form's own, and per name hanger its height and how far its content
 * reaches below it at scale 1 (the hanger scales with the name size).
 */
type HeadBottom = {
  form: number;
  hangers: Array<{ y: number; below: number }>;
};

/** measured while the head has no parent yet: its world box is its own */
const headBottom = (
  object: THREE.Object3D,
  names: THREE.Object3D[]
): HeadBottom => {
  const box = new THREE.Box3();
  let form = 0;
  for (const child of object.children) {
    if (names.includes(child)) continue;
    box.setFromObject(child);
    if (!box.isEmpty()) form = Math.min(form, box.min.y);
  }
  const hangers = names.map((hanger) => {
    box.setFromObject(hanger);
    return {
      y: hanger.position.y,
      below: box.isEmpty() ? 0 : Math.min(0, box.min.y - hanger.position.y),
    };
  });
  return { form, hangers };
};

/** head units from the stem's top down to the head's lowest point */
const dropOf = ({ form, hangers }: HeadBottom, nameScale: number) =>
  -hangers.reduce(
    (lowest, { y, below }) => Math.min(lowest, y + below * nameScale),
    form
  );

/** CSS px per quad at the current zoom: width, height, offset x, offset y (y up) */
type QuadLayout = () => [number, number, number, number];

type Billboards = { geometry: THREE.BufferGeometry; layouts: QuadLayout[] };

/** "Über Dach": one pin's head height, rewritten per frame where it is drawn */
type LiftedPin = {
  x: number;
  z: number;
  ground: number;
  roof: number;
  /** head height last written */
  y: number;
  /**
   * head and label quads at this pin: position attribute and quad index,
   * with size and offset (CSS px, y up) for how far they reach below the
   * stem's top
   */
  quads: Array<{
    attribute: THREE.BufferAttribute;
    sizes: THREE.BufferAttribute;
    offsets: THREE.BufferAttribute;
    quad: number;
  }>;
  /**
   * the stem: its colour group's buffer and segment index; with the
   * Bodenring also the dash distances (start 0, end = stem length)
   */
  stem: {
    buffer: THREE.InterleavedBuffer;
    segment: number;
    distances: THREE.InstancedInterleavedBuffer | null;
  } | null;
  /** the 3D head on this pin */
  solid: SolidPin | null;
};

const billboardGeometry = (anchors: number[]) => {
  const count = anchors.length / 3;
  const positions = new Float32Array(count * 12);
  const corners = new Float32Array(count * 8);
  const indices: number[] = [];
  const quad = [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5];
  for (let i = 0; i < count; i++) {
    for (let v = 0; v < 4; v++) {
      positions.set(anchors.slice(i * 3, i * 3 + 3), (i * 4 + v) * 3);
      corners[(i * 4 + v) * 2] = quad[v * 2];
      corners[(i * 4 + v) * 2 + 1] = quad[v * 2 + 1];
    }
    const base = i * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const sizes = new THREE.BufferAttribute(new Float32Array(count * 8), 2);
  const offsets = new THREE.BufferAttribute(new Float32Array(count * 8), 2);
  sizes.setUsage(THREE.DynamicDrawUsage);
  offsets.setUsage(THREE.DynamicDrawUsage);
  return new THREE.BufferGeometry()
    .setAttribute("position", new THREE.BufferAttribute(positions, 3))
    .setAttribute(
      "aSelected",
      new THREE.BufferAttribute(new Uint8Array(count * 4), 1)
    )
    .setAttribute("aCorner", new THREE.BufferAttribute(corners, 2))
    .setAttribute("aSize", sizes)
    .setAttribute("aOffset", offsets)
    .setIndex(indices);
};

/** writes every quad's size and offset for the current zoom */
const layoutBillboards = ({ geometry, layouts }: Billboards) => {
  const sizes = geometry.getAttribute("aSize") as THREE.BufferAttribute;
  const offsets = geometry.getAttribute("aOffset") as THREE.BufferAttribute;
  layouts.forEach((layout, i) => {
    const [w, h, x, y] = layout();
    for (let v = 0; v < 4; v++) {
      sizes.setXY(i * 4 + v, w, h);
      offsets.setXY(i * 4 + v, x, y);
    }
  });
  sizes.needsUpdate = true;
  offsets.needsUpdate = true;
};

/** a material's colour, where it has one (MeshBasic, LineMaterial) */
const materialColour = (material: THREE.Material) =>
  (material as THREE.Material & { color?: THREE.Color }).color;

const billboardMaterial = (
  shared: SharedUniforms,
  texture: THREE.Texture,
  pass: Pass
) =>
  new THREE.ShaderMaterial({
    vertexShader: BILLBOARD_VERTEX,
    fragmentShader: BILLBOARD_FRAGMENT,
    uniforms: {
      ...shared,
      uMap: { value: texture },
      uOpacity: { value: pass.opacity },
    },
    transparent: true,
    depthTest: pass.depthTest,
    depthFunc: pass.depthFunc,
    depthWrite: false,
  });

// ── the tab's runtime ────────────────────────────────────────

export const createPointPins = (
  map: MaplibreMap,
  options: {
    /** true for a `carma-layer-id` that belongs to a layer from the catalog */
    isCatalogLayer: (catalogId: string) => boolean;
    id?: string;
    /** One decorative solid at a known position instead of catalog symbols. */
    marker?: { lng: number; lat: number; icon: SolidIcon; cssHeight: number };
    onStatus?: (status: PointPinsStatus) => void;
  }
) => {
  const { isCatalogLayer, marker, onStatus, id = "carma-point-pins" } = options;
  let active = false;
  let settings: PointPinSettings = { ...DEFAULT_PIN_SETTINGS };
  let feeds: Feed[] = [];
  let pins: Pin[] = [];
  let pinsSignature = "";
  let builtSignature = "";
  let waiting = 0;
  let groundSamples: Array<{ lng: number; lat: number; g: number | null }> = [];
  // icon names that had no image at the last build
  const missingIcons = new Set<string>();
  let settingsTimer = 0;
  // head heights from the drawn mesh or LoD2 buildings
  const surface = createMeshPeaks(map);
  let builtMesh = "";
  let meshSeen = "";
  let meshSeenAt = 0;
  let meshBuiltAt = 0;
  let meshTimer = 0;

  // 2D paint values saved while faded, per style layer
  const savedPaint = new Map<string, Map<string, unknown>>();

  const iconSprites = new Map<string, Sprite>();
  const discTextures = new Map<string, THREE.Texture>();
  // the icon's own colour per icon name, once its image is there
  const iconColours = new Map<string, string | null>();
  const colourOfIcon = (name: string): string | null => {
    if (iconColours.has(name)) return iconColours.get(name) ?? null;
    const image = styleImage(map, name);
    if (!image) return null;
    const colour = iconColour(image);
    iconColours.set(name, colour);
    return colour;
  };

  const shared: SharedUniforms = {
    uSelectionBlue: { value: srgbVec(SELECTION_BLUE) },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uPixelRatio: { value: 1 },
    uCenterW: { value: 1 },
    uDaylight: { value: 1 },
  };
  // stems, dashed stems and rings: their colour as built, scaled by daylight
  const lineColours = new Map<THREE.Material, THREE.Color>();
  let lineDaylight = 1;
  const resolution = new THREE.Vector2();
  const centre = new THREE.Vector4();

  // draw order: ground dots, stems, heads, labels; each in its passes
  const drawn: THREE.Object3D[] = [];
  // quads whose size follows the zoom
  const billboards: Billboards[] = [];
  // label textures of the current build, freed with it
  const buildTextures: THREE.Texture[] = [];
  let laidOutZoom = Number.NaN;
  // "Über Dach": pins whose head height liftHeads rewrites per frame
  const lifted: LiftedPin[] = [];
  const probe = new THREE.Vector4();
  const probeUp = new THREE.Vector4();
  // 3D heads of the current build: own GPU resources, drawn last in their passes
  const kit = createSolidKit();
  const solidRoot = new THREE.Group();
  const solidPins: SolidPin[] = [];
  const targets: PinTargets = { solids: new Map(), billboards: new Map() };
  let selection: PolygonSelection = [];
  let outline: ReturnType<typeof createPinOutline> = null;
  const syncSelection = () => {
    outline?.dispose();
    outline = createPinOutline(
      markSelectedPins(targets, selection),
      shared.uSelectionBlue.value
    );
  };
  let pickCamera: THREE.Camera | undefined;
  let solidPasses: SolidPass[] = [];
  // the icon as a 3D head needs it, per icon name and colour
  const solidIcons = new Map<string, { icon: SolidIcon; cssHeight: number }>();
  const sunAt = new THREE.Vector3();
  const sunTarget = new THREE.Vector3();
  const skyLight = new THREE.Vector3();

  const overlay = createLabOverlay(map, id, (renderer, frame) => {
    if (!active || !drawn.length) return;
    const camera = frame.renderCamera;
    pickCamera = camera;
    resolution.set(frame.viewport.x, frame.viewport.y);
    shared.uViewport.value.copy(resolution);
    shared.uPixelRatio.value =
      frame.cssViewport.x > 0 ? frame.viewport.x / frame.cssViewport.x : 1;
    // camera to map centre, the reference of MapLibre's tilt scaling
    const centreLngLat = map.getCenter();
    const local = overlay.toLocal(centreLngLat.lng, centreLngLat.lat);
    const elevation = (map as unknown as { transform?: { elevation?: number } })
      .transform?.elevation;
    root.updateWorldMatrix(true, false);
    centre
      .set(local.x, numberOr(elevation, 0), local.z, 1)
      .applyMatrix4(root.matrixWorld)
      .applyMatrix4(camera.matrixWorldInverse)
      .applyMatrix4(camera.projectionMatrix);
    if (centre.w > 0) shared.uCenterW.value = centre.w;
    const zoom = map.getZoom();
    if (zoom !== laidOutZoom) {
      laidOutZoom = zoom;
      for (const set of billboards) layoutBillboards(set);
      for (const pin of solidPins) sizeSolid(pin, zoom);
    }
    // after the sizes: the lift reads how far each head reaches down
    liftHeads(camera);
    placeSolids(camera, zoom);
    syncCasters();
    // Thorsten 19.12.: the whole pin darkens with the simulated daylight
    const light = daylight();
    shared.uDaylight.value = light ** (1 / 2.2);
    if (Math.abs(light - lineDaylight) >= 1e-3) {
      lineDaylight = light;
      for (const [material, built] of lineColours) {
        materialColour(material)?.copy(built).multiplyScalar(light);
      }
    }
    for (const object of drawn) {
      if (object instanceof LineSegments2) {
        (object.material as LineMaterial).resolution.copy(resolution);
      }
      renderer.render(object, camera);
    }
    if (solidPins.length) {
      kit.setDaylight(light);
      // the Würfel always stands fixed: icons on all four sides or the top
      kit.setCubeAllSides(true);
      // Thorsten 19.12.: the top icon reads upright from where the map is
      // looked at, in quarter turns (a cube top looks the same each way);
      // unturned its top edge points to compass -CUBE_YAW, switches at 45°
      kit.setCubeTopTurn((map.getBearing() + (CUBE_YAW * 180) / Math.PI) / 90);
      if (settings.occlusion === "front") {
        outline?.prepareFrontDepth(renderer, camera, frame.cssViewport);
      }
      solidPasses.forEach((pass, index) => {
        kit.usePass(index, pass);
        renderer.render(solidRoot, camera);
      });
      outline?.render(renderer, camera, frame.cssViewport);
    }
  });
  const { root } = overlay;
  root.add(solidRoot);

  // ── Schatten: the 3D heads as casters in the shadow simulation ──
  // The heads are drawn by an overlay runtime, which the shadow simulation
  // leaves out. A second, ordinary runtime with the same origin (so the same
  // local metres) carries a copy of every head that writes neither colour nor
  // depth: the shadow simulation counts it as a caster, the screen never
  // shows it. Its pose follows the drawn head per frame; the simulation hears
  // of it once the camera rests, its own refresh batches the rest.
  const casterRoot = new THREE.Group();
  casterRoot.name = `${id}-shadows`;
  const casterMaterial = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    shadowSide: THREE.DoubleSide,
  });
  const casterPins: Array<{
    pin: SolidPin;
    copy: THREE.Object3D;
    names: THREE.Object3D[];
  }> = [];
  let castersDirty = false;
  let casterHost: SharedThreeSceneLayer | null = null;
  let unregisterCasters: (() => void) | null = null;
  const casterRuntime: SharedThreeSceneRuntime = {
    id: `${id}-shadows`,
    originLngLat: overlay.originLngLat,
    root: casterRoot,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    update: () => undefined,
    dispose: () => undefined,
  };

  /** runtime in the shared scene while casters are wanted, out otherwise */
  const syncCasterHost = () => {
    const shared =
      active && settings.shadows && casterPins.length
        ? getSharedThreeSceneLayer(map)
        : null;
    const host = shared && !shared.isRenderingPaused() ? shared : null;
    if (casterHost && casterHost !== host) {
      if (casterHost.hasRuntime(casterRuntime.id)) {
        casterHost.removeRuntime(casterRuntime.id);
      }
    }
    if (host && !host.hasRuntime(casterRuntime.id)) {
      host.addRuntime(casterRuntime);
      castersDirty = true;
    }
    casterHost = host;
    // Registered, the shadow simulation knows a runtime without a persistent
    // geometry revision and restores no stored shadows, which lack the pins.
    // Registering and unregistering both tell it the scene changed.
    if (host && !unregisterCasters) {
      unregisterCasters = registerSharedThreeSceneRuntime(map, casterRuntime);
    } else if (!host && unregisterCasters) {
      const unregister = unregisterCasters;
      unregisterCasters = null;
      castersDirty = false;
      unregister();
    }
  };
  map.on("render", syncCasterHost);

  /** an invisible copy of a 3D head that only casts */
  const addCaster = (pin: SolidPin) => {
    const copy = pin.holder.clone(true);
    copy.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = casterMaterial;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        // never in the way of a click on the map
        mesh.raycast = () => undefined;
      } else if (
        (object as THREE.Line).isLine ||
        (object as THREE.Points).isPoints ||
        (object as THREE.Sprite).isSprite
      ) {
        object.visible = false;
      }
    });
    casterRoot.add(copy);
    casterPins.push({
      pin,
      copy,
      names: pin.names.map(
        (hanger) => copy.children[pin.holder.children.indexOf(hanger)]
      ),
    });
  };

  /** tells the shadow simulation once the copies moved and the map rests */
  const notifyCasters = () => {
    if (!castersDirty || !casterHost || map.isMoving()) return;
    castersDirty = false;
    notifySharedThreeSceneContentChanged(map, { roots: [casterRoot] });
  };

  /** after placeSolids: every copy takes its head's pose where it moved */
  const syncCasters = () => {
    if (!casterHost) return;
    for (const { pin, copy, names } of casterPins) {
      const { holder } = pin;
      const moved =
        copy.position.distanceTo(holder.position) > CASTER_MOVE_M ||
        copy.quaternion.angleTo(holder.quaternion) > CASTER_TURN_RAD ||
        Math.abs(copy.scale.x / holder.scale.x - 1) > CASTER_SCALE_RATIO ||
        names.some(
          (hanger, i) =>
            Math.abs(hanger.scale.x / pin.names[i].scale.x - 1) >
              CASTER_SCALE_RATIO ||
            hanger.quaternion.angleTo(pin.names[i].quaternion) > CASTER_TURN_RAD
        );
      if (!moved) continue;
      copy.position.copy(holder.position);
      copy.quaternion.copy(holder.quaternion);
      copy.scale.copy(holder.scale);
      names.forEach((hanger, i) => {
        hanger.scale.copy(pin.names[i].scale);
        hanger.quaternion.copy(pin.names[i].quaternion);
      });
      castersDirty = true;
    }
    notifyCasters();
  };

  // the last frame of a move left the copies dirty: one more frame tells
  const onMoveEnd = () => {
    if (castersDirty) map.triggerRepaint();
  };
  map.on("moveend", onMoveEnd);

  // ── feeds ──
  const originalPaint = (layerId: string, property: string): unknown => {
    const saved = savedPaint.get(layerId);
    if (saved?.has(property)) return saved.get(property);
    return map.getPaintProperty(layerId, property);
  };

  const toPainter = (
    layer: SymbolLayerSpecification,
    catalogId: string,
    layout: Record<string, unknown>
  ): Painter | null => {
    try {
      const paint = (property: string) =>
        normalize(
          originalPaint(layer.id, property) ?? paintSpec[property].default,
          paintSpec[property]
        );
      const lay = (property: string) =>
        normalize(
          layout[property] ?? layoutSpec[property].default,
          layoutSpec[property]
        );
      return {
        layer,
        catalogId,
        filter: featureFilter(
          layer.filter as Parameters<typeof featureFilter>[0]
        ),
        minzoom: layer.minzoom ?? 0,
        maxzoom: layer.maxzoom ?? 24,
        icon: layout["icon-image"] !== undefined ? lay("icon-image") : null,
        iconSize: lay("icon-size"),
        iconOpacity: paint("icon-opacity"),
        text: layout["text-field"] !== undefined ? lay("text-field") : null,
        textSize: lay("text-size"),
        textOffset: lay("text-offset"),
        textAnchor: lay("text-anchor"),
        textMaxWidth: lay("text-max-width"),
        textLineHeight: lay("text-line-height"),
        textFont: lay("text-font"),
        textOpacity: paint("text-opacity"),
        textColour: paint("text-color"),
        haloColour: paint("text-halo-color"),
        haloWidth: paint("text-halo-width"),
      };
    } catch (error) {
      console.warn("[3D point layers] style layer not usable", layer.id, error);
      return null;
    }
  };

  /** every symbol layer of a catalog layer placed at points, per source + source-layer */
  const findFeeds = (): Feed[] => {
    if (marker) return [];
    const byKey = new Map<string, Feed>();
    for (const layer of map.getStyle()?.layers ?? []) {
      if (layer.type !== "symbol") continue;
      const metadata = layer.metadata as Record<string, unknown> | undefined;
      const catalogId = metadata?.["carma-layer-id"];
      if (typeof catalogId !== "string" || !isCatalogLayer(catalogId)) continue;
      const layout = (layer.layout ?? {}) as Record<string, unknown>;
      if (layout["visibility"] === "none") continue;
      const placement = layout["symbol-placement"];
      if (placement !== undefined && placement !== "point") continue;
      if (
        layout["icon-image"] === undefined &&
        layout["text-field"] === undefined
      )
        continue;
      const sourceLayer = layer["source-layer"];
      const key = `${catalogId}|${layer.source}|${sourceLayer ?? ""}`;
      const painter = toPainter(layer, catalogId, layout);
      if (!painter) continue;
      let feed = byKey.get(key);
      if (!feed) {
        feed = {
          key,
          source: layer.source,
          sourceLayer: sourceLayer ?? "",
          painters: [],
        };
        byKey.set(key, feed);
      }
      // style order is bottom to top; the topmost painter decides
      feed.painters.unshift(painter);
    }
    // A separate text layer can supply names for an icon layer. Leave
    // standalone text (including polygon and road labels) alone.
    return [...byKey.values()].filter((feed) =>
      feed.painters.some((painter) => painter.icon !== null)
    );
  };

  const feedsKey = (list: Feed[]) =>
    list
      .map(
        (feed) =>
          `${feed.key}:${feed.painters
            .map((painter) => painter.layer.id)
            .join("+")}`
      )
      .join(",");

  // ── fading the 2D symbols ──
  const pointFeeds = new Set<string>();
  const fade = () => {
    const keep = new Set<string>();
    for (const feed of feeds) {
      if (!pointFeeds.has(feed.key)) continue;
      for (const {
        layer: { id: layerId },
      } of feed.painters) {
        if (!map.getLayer(layerId)) continue;
        keep.add(layerId);
        const saved = savedPaint.get(layerId) ?? new Map<string, unknown>();
        for (const property of FADED_PROPERTIES) {
          const current: unknown = map.getPaintProperty(layerId, property);
          if (current === FADED_OPACITY) continue;
          // first fade, or a style diff put the style's value back since
          saved.set(property, current);
          map.setPaintProperty(layerId, property, FADED_OPACITY);
        }
        savedPaint.set(layerId, saved);
      }
    }
    unfade(keep);
  };

  const unfade = (keep = new Set<string>()) => {
    for (const [layerId, saved] of savedPaint) {
      if (keep.has(layerId)) continue;
      savedPaint.delete(layerId);
      if (!map.getLayer(layerId)) continue;
      for (const [property, value] of saved) {
        if (map.getPaintProperty(layerId, property) === FADED_OPACITY) {
          map.setPaintProperty(layerId, property, (value ?? null) as never);
        }
      }
    }
  };

  // ── points from the loaded tiles ──
  const collect = () => {
    pointFeeds.clear();
    if (marker) {
      if (!pins.length) {
        pins = [
          {
            lng: marker.lng,
            lat: marker.lat,
            colour: marker.icon.colour,
            subject: { type: 1, id: undefined, properties: {} },
            icon: { name: id, size: normalize(1, layoutSpec["icon-size"]) },
            label: null,
          },
        ];
        pinsSignature = id;
      }
      return;
    }
    const byIdentity = new Map<string, Pin[]>();
    const zoom = map.getZoom();
    const globals = { zoom };
    for (const feed of feeds) {
      let features: ReturnType<MaplibreMap["querySourceFeatures"]> = [];
      try {
        features = map.querySourceFeatures(
          feed.source,
          feed.sourceLayer ? { sourceLayer: feed.sourceLayer } : undefined
        );
      } catch (error) {
        console.warn("[3D point layers] query failed", feed.key, error);
        continue;
      }
      // A point placement can also label line or polygon geometry. Fading
      // affects a whole style layer, so leave mixed geometry feeds intact.
      if (
        !features.length ||
        !features.every(
          ({ geometry }) =>
            geometry.type === "Point" || geometry.type === "MultiPoint"
        )
      )
        continue;
      pointFeeds.add(feed.key);
      for (const feature of features) {
        const geometry = feature.geometry;
        if (geometry.type !== "Point" && geometry.type !== "MultiPoint")
          continue;
        const properties = (feature.properties ?? {}) as Record<
          string,
          unknown
        >;
        const subject: Subject = { type: 1, id: feature.id, properties };
        let painterHit: Painter | undefined;
        let icon: PinIcon | null = null;
        let label: PinLabel | null = null;
        // "An": names also where the style hides them (zoom range, opacity)
        const namesAlways = settings.labels === "on";
        for (const painter of feed.painters) {
          // the layer's own zoom range, as on the flat map
          const inRange = zoom >= painter.minzoom && zoom < painter.maxzoom;
          if (!inRange && !(namesAlways && painter.text)) continue;
          try {
            if (!painter.filter.filter(globals, subject as never)) continue;
          } catch {
            continue;
          }
          if (
            !icon &&
            inRange &&
            painter.icon &&
            numberOr(evaluate(painter.iconOpacity, zoom, subject), 1) > 0
          ) {
            const name = imageNameOf(evaluate(painter.icon, zoom, subject));
            if (name) {
              icon = { name, size: painter.iconSize };
              painterHit = painter;
            }
          }
          if (
            !label &&
            settings.labels !== "off" &&
            painter.text &&
            (namesAlways ||
              numberOr(evaluate(painter.textOpacity, zoom, subject), 1) > 0)
          ) {
            const text = textOf(evaluate(painter.text, zoom, subject));
            const font = evaluate(painter.textFont, zoom, subject);
            if (text) {
              painterHit ??= painter;
              label = {
                text,
                colour:
                  colourOf(evaluate(painter.textColour, zoom, subject)) ??
                  "#000000",
                halo:
                  colourOf(evaluate(painter.haloColour, zoom, subject)) ??
                  NO_HALO,
                haloWidth: numberOr(
                  evaluate(painter.haloWidth, zoom, subject),
                  0
                ),
                font: Array.isArray(font)
                  ? font.map(String)
                  : ["Open Sans Regular"],
                anchor: String(
                  evaluate(painter.textAnchor, zoom, subject) ?? "center"
                ),
                maxWidth: numberOr(
                  evaluate(painter.textMaxWidth, zoom, subject),
                  10
                ),
                lineHeight: numberOr(
                  evaluate(painter.textLineHeight, zoom, subject),
                  1.2
                ),
                size: painter.textSize,
                offset: painter.textOffset,
              };
            }
          }
        }
        if (!painterHit) continue;
        // Source queries lack the symbol layer and its catalog metadata.
        const { catalogId, layer } = painterHit;
        const hit = Object.assign(feature, {
          layer,
          source: feed.source,
          sourceLayer: feed.sourceLayer,
          state: {},
        });
        const identity =
          feature.id !== undefined && feature.id !== null
            ? `${feed.key}|id:${String(feature.id)}`
            : `${feed.key}|props:${JSON.stringify(properties)}`;
        const list = byIdentity.get(identity) ?? [];
        const points =
          geometry.type === "Point"
            ? [geometry.coordinates as LngLatPair]
            : (geometry.coordinates as LngLatPair[]);
        for (const point of points) {
          // the same point repeats in every loaded tile that buffers it
          if (
            list.some(
              (pin) => metresBetween([pin.lng, pin.lat], point) < SAME_POINT_M
            )
          ) {
            continue;
          }
          list.push({
            feature: hit,
            catalogId,
            lng: point[0],
            lat: point[1],
            subject,
            // the icon's colour at every zoom; the name's only where there is no icon
            colour:
              (icon ? colourOfIcon(icon.name) : null) ??
              label?.colour ??
              FALLBACK_COLOUR,
            icon,
            label,
          });
        }
        byIdentity.set(identity, list);
      }
    }
    pins = [...byIdentity.values()].flat();
    pinsSignature = pins
      .map(
        (pin) =>
          `${pin.feature?.layer.id}|${pin.feature?.id}|${JSON.stringify(
            pin.subject.properties
          )}|${pin.lng.toFixed(6)},${pin.lat.toFixed(6)}|${
            pin.icon?.name ?? ""
          }|${pin.label?.text ?? ""}|${pin.colour}`
      )
      .sort()
      .join(";");
  };

  // ── building ──
  const report = () => {
    if (!onStatus) return;
    const counts = new Map<string, number>();
    for (const feed of feeds) {
      for (const painter of feed.painters) {
        if (!counts.has(painter.catalogId)) counts.set(painter.catalogId, 0);
      }
    }
    if (active) {
      for (const pin of pins)
        if (pin.catalogId)
          counts.set(pin.catalogId, (counts.get(pin.catalogId) ?? 0) + 1);
    }
    onStatus?.({
      layers: [...counts].map(([id, count]) => ({
        id,
        pins: active ? count : 0,
      })),
      pins: active ? pins.length - waiting : 0,
      waiting: active ? waiting : 0,
    });
  };

  const clear = () => {
    outline?.dispose();
    outline = null;
    for (const object of drawn) {
      root.remove(object);
      disposeTree(object);
    }
    drawn.length = 0;
    lineColours.clear();
    billboards.length = 0;
    lifted.length = 0;
    for (const texture of buildTextures) texture.dispose();
    buildTextures.length = 0;
    // the copies share the kit's geometries: out of the scene before they go
    if (casterPins.length) castersDirty = true;
    casterRoot.clear();
    casterPins.length = 0;
    solidRoot.clear();
    solidPins.length = 0;
    targets.solids.clear();
    targets.billboards.clear();
    pickCamera = undefined;
    kit.dispose();
    window.clearTimeout(meshTimer);
  };

  const iconFor = (name: string): Sprite | null => {
    const known = iconSprites.get(name);
    if (known) return known;
    const sprite = iconSprite(map, name);
    if (!sprite) {
      missingIcons.add(name);
      return null;
    }
    missingIcons.delete(name);
    iconSprites.set(name, sprite);
    return sprite;
  };

  const solidFor = (name: string, colour: string) => {
    if (marker) return marker;
    const key = `${name}|${colour}`;
    const known = solidIcons.get(key);
    if (known) return known;
    const image = styleImage(map, name);
    if (!image?.data) {
      missingIcons.add(name);
      return null;
    }
    const entry = {
      icon: solidIcon(imageCanvas(image), image.data.data, colour),
      cssHeight: image.data.height / (image.pixelRatio ?? 1),
    };
    solidIcons.set(key, entry);
    return entry;
  };

  const discFor = (css: string) => {
    let texture = discTextures.get(css);
    if (!texture) {
      texture = discTexture(css);
      discTextures.set(css, texture);
    }
    return texture;
  };

  /** absolute height of the highest object around a point whose ground is known */
  const roofOf = (pin: Pin, ground: number): number => {
    const half = ROOF_PROBE_M / 2;
    const dLat = half / 111320;
    const dLng = half / (111320 * Math.cos((pin.lat * Math.PI) / 180));
    const square: LngLatPair[] = [
      [pin.lng - dLng, pin.lat - dLat],
      [pin.lng + dLng, pin.lat - dLat],
      [pin.lng + dLng, pin.lat + dLat],
      [pin.lng - dLng, pin.lat + dLat],
      [pin.lng - dLng, pin.lat - dLat],
    ];
    const peak = surface.peakOf(`${pin.lng.toFixed(7)},${pin.lat.toFixed(7)}`, [
      [square],
    ]);
    return peak ? Math.max(peak.top, ground) : ground;
  };

  /**
   * "Über Dach": the gap above the roof is `settings.lift` metres at the
   * reference zoom, scaled per frame with the zoom and, per pin, with its
   * distance and MapLibre's tilt factor, so it keeps its proportion to the
   * icon on screen. The gap counts from the head's lowest edge (Thorsten
   * 19.12.): the name sign or label below the icon, without names the head's
   * own bottom; the stem's top rises by that much.
   */
  const liftHeads = (camera: THREE.Camera) => {
    if (settings.heightMode !== "roof" || !lifted.length) return;
    const centreW = shared.uCenterW.value;
    const zoom = map.getZoom();
    const atCentre = pinLiftAt(settings.lift, zoom);
    const metresPerPxAtCentre =
      1 / (overlay.meterScale * WORLD_PX_AT_ZOOM_0 * 2 ** zoom);
    // CSS px per unit of clip y / w: half the viewport's CSS height
    const halfCssHeight =
      shared.uViewport.value.y / shared.uPixelRatio.value / 2;
    const touched = new Set<THREE.BufferAttribute | THREE.InterleavedBuffer>();
    for (const pin of lifted) {
      probe
        .set(pin.x, pin.roof, pin.z, 1)
        .applyMatrix4(root.matrixWorld)
        .applyMatrix4(camera.matrixWorldInverse)
        .applyMatrix4(camera.projectionMatrix);
      const w = Math.max(probe.w, 1e-6);
      const tilt = Math.min(4, Math.max(0, 0.5 + (0.5 * centreW) / w));
      const gap = atCentre * tilt * (w / centreW);
      const metresPerPx = (metresPerPxAtCentre * w) / centreW;
      // metres from the stem's top down to the head's lowest edge
      let below = 0;
      if (pin.solid) {
        // a 3D head is as many metres big as its icon's CSS px (placeSolids)
        below = pin.solid.drop * pin.solid.iconPx * tilt * metresPerPx;
      } else {
        // flat: icon centred on the stem's top, the label under it, in CSS px
        let px = 0;
        for (const { sizes, offsets, quad } of pin.quads) {
          px = Math.max(px, sizes.getY(quad * 4) / 2 - offsets.getY(quad * 4));
        }
        if (px > 0) {
          // CSS px one metre up the stem covers on screen
          probeUp
            .set(pin.x, pin.roof + 1, pin.z, 1)
            .applyMatrix4(root.matrixWorld)
            .applyMatrix4(camera.matrixWorldInverse)
            .applyMatrix4(camera.projectionMatrix);
          const up =
            (probeUp.y / Math.max(probeUp.w, 1e-6) - probe.y / w) *
            halfCssHeight;
          const pxPerMetre = Math.max(up, MIN_BOTTOM_VIEW_SIN / metresPerPx);
          below = (px * tilt) / pxPerMetre;
        }
      }
      const y = Math.max(pin.ground + MIN_HEAD_M, pin.roof + gap) + below;
      if (Math.abs(y - pin.y) < 0.01) continue;
      pin.y = y;
      for (const { attribute, quad } of pin.quads) {
        for (let v = 0; v < 4; v++) attribute.setY(quad * 4 + v, y);
        touched.add(attribute);
      }
      if (pin.stem) {
        // the segment's end vertex: x, y, z after its start x, y, z
        pin.stem.buffer.array[pin.stem.segment * 6 + 4] = y;
        touched.add(pin.stem.buffer);
        // the dashes keep their metres: the end distance is the stem's length
        if (pin.stem.distances) {
          pin.stem.distances.array[pin.stem.segment * 2 + 1] = y - pin.ground;
          touched.add(pin.stem.distances);
        }
      }
      if (pin.solid) pin.solid.y = y;
    }
    for (const item of touched) item.needsUpdate = true;
  };

  /** a 3D head's icon and name size at a zoom */
  const sizeSolid = (pin: SolidPin, zoom: number) => {
    pin.iconPx = Math.max(1, pin.iconPxAt(zoom));
    // the name keeps its own size against the icon's, as on the flat map
    pin.nameScale =
      pin.namePxAt && pin.builtNamePx > 0
        ? pin.namePxAt(zoom) / pin.builtNamePx / (pin.iconPx / pin.builtIconPx)
        : 1;
    for (const hanger of pin.names) hanger.scale.setScalar(pin.nameScale);
    pin.drop = dropOf(pin.bottom, pin.nameScale);
  };

  /**
   * Every 3D head on its stem: as many metres big as its icon's CSS px at
   * its distance with MapLibre's tilt factor (the billboards' rule), turned
   * about the vertical: "Auto" all alike to the camera's compass direction
   * (aiming at the eye swung them towards the map centre in views from
   * straight above, Thorsten 19.12.), else to the fixed heading.
   * The Würfel always stands fixed with its front to the south
   * (`CUBE_YAW`); Richtung turns only its name sign (Thorsten 19.12.).
   */
  const placeSolids = (camera: THREE.Camera, zoom: number) => {
    if (!solidPins.length) return;
    const centreW = shared.uCenterW.value;
    const metresPerPxAtCentre =
      1 / (overlay.meterScale * WORLD_PX_AT_ZOOM_0 * 2 ** zoom);
    // local x east, z south: heading 0 (north) is -z, 180 (south) is +z.
    // Auto = the front faces back along the view: heading bearing + 180
    const facingYaw =
      settings.facing === "fixed"
        ? Math.PI - (settings.heading * Math.PI) / 180
        : (-map.getBearing() * Math.PI) / 180;
    const cubes = settings.form === "cube";
    const yaw = cubes ? CUBE_YAW : facingYaw;
    // the name hangers sit on the head's axis: turning them on their own
    // vertical gives the name sign the Richtung while the cube stays put
    const nameYaw = cubes ? facingYaw - CUBE_YAW : 0;
    for (const pin of solidPins) {
      probe
        .set(pin.x, pin.y, pin.z, 1)
        .applyMatrix4(root.matrixWorld)
        .applyMatrix4(camera.matrixWorldInverse)
        .applyMatrix4(camera.projectionMatrix);
      const w = Math.max(probe.w, 1e-6);
      const tilt = Math.min(4, Math.max(0, 0.5 + (0.5 * centreW) / w));
      const metresPerPx = (metresPerPxAtCentre * w) / centreW;
      pin.holder.position.set(pin.x, pin.y, pin.z);
      pin.holder.scale.setScalar(pin.iconPx * tilt * metresPerPx);
      pin.holder.rotation.y = yaw;
      for (const hanger of pin.names) hanger.rotation.y = nameYaw;
    }
  };

  /**
   * The colour factor of the 3D heads: 1 without the shadow simulation, else
   * the light its sun and sky give an upward surface (what Three's Lambert
   * shading of the buildings adds up: ambient + probe irradiance + sun x
   * cos), as a share of DAYLIGHT_FULL, at least DAYLIGHT_FLOOR.
   */
  const daylight = (): number => {
    const shared = getSharedThreeSceneLayer(map);
    if (!shared) return 1;
    const scene = shared.getScene();
    const sky = scene.children.find((child) => child.name === SIM_SKY_LIGHT) as
      | THREE.LightProbe
      | undefined;
    if (!sky?.isLightProbe) return 1;
    const luminance = (r: number, g: number, b: number) =>
      0.2126 * r + 0.7152 * g + 0.0722 * b;
    let light = 0;
    for (const child of scene.children) {
      const ambient = child as THREE.AmbientLight;
      if (ambient.isAmbientLight && ambient.visible) {
        const { r, g, b } = ambient.color;
        light += ambient.intensity * luminance(r, g, b);
      }
    }
    sky.sh.getIrradianceAt(THREE.Object3D.DEFAULT_UP, skyLight);
    light += sky.intensity * luminance(skyLight.x, skyLight.y, skyLight.z);
    const sun = shared
      .getLocalFrameGroup()
      .children.find((child) => child.name === SIM_SUN_LIGHT) as
      | THREE.DirectionalLight
      | undefined;
    if (sun?.isDirectionalLight && sun.visible) {
      sun.getWorldPosition(sunAt);
      sun.target.getWorldPosition(sunTarget);
      const height = Math.max(0, sunAt.sub(sunTarget).normalize().y);
      const { r, g, b } = sun.color;
      light += sun.intensity * height * luminance(r, g, b);
    }
    return Math.min(1, Math.max(DAYLIGHT_FLOOR, light / DAYLIGHT_FULL));
  };

  const add = (object: THREE.Object3D) => {
    object.frustumCulled = false;
    root.add(object);
    drawn.push(object);
    // coloured materials (stems, rings) take the current daylight from here on
    const materials = (object as THREE.Mesh).material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    for (const material of materials === undefined
      ? []
      : Array.isArray(materials)
      ? materials
      : [materials]) {
      const colour = materialColour(material);
      if (!colour || lineColours.has(material)) continue;
      lineColours.set(material, colour.clone());
      colour.multiplyScalar(lineDaylight);
    }
  };

  /**
   * One pin's Bodenring into its colour group: RING_SEGMENTS angles, inner
   * and outer edge each on MapLibre's ground at that spot (the pin's own
   * ground where none is loaded), DOT_LIFT_M above it like the dot.
   */
  const pushRing = (
    into: { positions: number[]; indices: number[] },
    pin: Pin,
    x: number,
    z: number,
    g: number,
    ground: (lng: number, lat: number) => number | null
  ) => {
    const base = into.positions.length / 3;
    const metresPerLng = 111320 * Math.cos((pin.lat * Math.PI) / 180);
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const angle = (i / RING_SEGMENTS) * Math.PI * 2;
      for (const radius of [RING_INNER_M, RING_OUTER_M]) {
        // local x east, z south
        const dx = Math.cos(angle) * radius;
        const dz = Math.sin(angle) * radius;
        const y =
          ground(pin.lng + dx / metresPerLng, pin.lat - dz / 111320) ?? g;
        into.positions.push(x + dx, y + DOT_LIFT_M, z + dz);
      }
    }
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a = base + i * 2;
      const b = base + ((i + 1) % RING_SEGMENTS) * 2;
      into.indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  };

  const build = () => {
    clear();
    groundSamples = [];
    waiting = 0;
    builtSignature = pinsSignature;
    builtMesh = settings.heightMode === "fixed" ? "" : surface.signature();
    meshBuiltAt = performance.now();
    laidOutZoom = Number.NaN;
    if (!active || !pins.length) {
      report();
      map.triggerRepaint();
      return;
    }
    const ground = createGroundSampler(map);
    // only icon and name follow "Verdeckung"; stem and ground dot never show
    // through buildings (Thorsten 18.12.: seen through, the dot lands on
    // another building's wall)
    const passes = passesFor(settings.occlusion);
    const groundPasses = passesFor("hidden");
    const zoom = map.getZoom();
    const pixelRatio = map.getPixelRatio();
    const solidForm = isSolidForm(settings.form) ? settings.form : null;
    solidPasses = solidPassesFor(settings.occlusion);
    const dots = new Map<
      string,
      { anchors: number[]; layouts: QuadLayout[] }
    >();
    const stems = new Map<string, number[]>();
    const rings = new Map<string, { positions: number[]; indices: number[] }>();
    const heads = new Map<
      string,
      {
        sprite: Sprite;
        anchors: number[];
        layouts: QuadLayout[];
        features: MapGeoJSONFeature[];
      }
    >();
    const labels: Array<{
      feature: MapGeoJSONFeature;
      texture: THREE.Texture;
      anchor: number[];
      layout: QuadLayout;
    }> = [];
    const dotLayout: QuadLayout = () => [DOT_PX, DOT_PX, 0, 0];
    // "Über Dach": what each pin's per-frame lift rewrites, by group key and index
    const roofMode = settings.heightMode === "roof";
    const pendingLifts: Array<{
      x: number;
      z: number;
      ground: number;
      roof: number;
      heads: Array<[string, number]>;
      labels: number[];
      stem: [string, number];
      solid: SolidPin | null;
    }> = [];
    for (const pin of pins) {
      const g = ground(pin.lng, pin.lat);
      groundSamples.push({ lng: pin.lng, lat: pin.lat, g });
      if (g === null) {
        waiting++;
        continue;
      }
      const roof = roofMode ? roofOf(pin, g) : g;
      // "Über Dach" starts at the roof; liftHeads sets the gap before the first draw
      const head = roofMode
        ? Math.max(g + MIN_HEAD_M, roof)
        : g + settings.height;
      const { x, z } = overlay.toLocal(pin.lng, pin.lat);
      const dot = dots.get(pin.colour) ?? { anchors: [], layouts: [] };
      dot.anchors.push(x, g + DOT_LIFT_M, z);
      dot.layouts.push(dotLayout);
      dots.set(pin.colour, dot);
      if (settings.ring) {
        const ring = rings.get(pin.colour) ?? { positions: [], indices: [] };
        pushRing(ring, pin, x, z, g, ground);
        rings.set(pin.colour, ring);
      }
      const stem = stems.get(pin.colour) ?? [];
      const pending = roofMode
        ? {
            x,
            z,
            ground: g,
            roof,
            heads: [] as Array<[string, number]>,
            labels: [] as number[],
            stem: [pin.colour, stem.length / 6] as [string, number],
            solid: null as SolidPin | null,
          }
        : null;
      if (pending) pendingLifts.push(pending);
      stem.push(x, g, z, x, head, z);
      stems.set(pin.colour, stem);
      const { icon, label, subject } = pin;
      // a 3D head carries icon and name; pins without an icon stay flat
      const solid = solidForm && icon ? solidFor(icon.name, pin.colour) : null;
      if (solidForm && icon && solid) {
        const iconPxAt = (at: number) =>
          solid.cssHeight * numberOr(evaluate(icon.size, at, subject), 1);
        const builtIconPx = Math.max(1, iconPxAt(zoom));
        const namePxAt =
          label && settings.labels !== "off"
            ? (at: number) => numberOr(evaluate(label.size, at, subject), 16)
            : null;
        const builtNamePx = namePxAt ? namePxAt(zoom) : 0;
        const name: SolidName | null =
          label && namePxAt
            ? {
                text: label.text,
                px: builtNamePx,
                font: label.font,
                maxWidth: label.maxWidth,
                lineHeight: label.lineHeight,
                colour: label.colour,
                board: label.halo === NO_HALO ? "#ffffff" : label.halo,
              }
            : null;
        const made = kit.head(
          solidForm,
          solid.icon,
          `${icon.name}|${pin.colour}`,
          builtIconPx,
          name
        );
        const bottom = headBottom(made.object, made.names);
        solidRoot.add(made.object);
        const solidPin: SolidPin = {
          holder: made.object,
          names: made.names,
          x,
          z,
          y: head,
          iconPxAt,
          namePxAt,
          builtIconPx,
          builtNamePx,
          iconPx: builtIconPx,
          nameScale: 1,
          bottom,
          drop: dropOf(bottom, 1),
        };
        solidPins.push(solidPin);
        if (pin.feature) targets.solids.set(solidPin.holder, pin.feature);
        if (settings.shadows) addCaster(solidPin);
        if (pending) pending.solid = solidPin;
        continue;
      }
      if (!pin.feature) continue;
      if (icon) {
        const sprite = iconFor(icon.name);
        if (sprite) {
          const key = `icon:${icon.name}`;
          const entry = heads.get(key) ?? {
            sprite,
            anchors: [],
            layouts: [],
            features: [],
          };
          entry.features.push(pin.feature);
          pending?.heads.push([key, entry.anchors.length / 3]);
          entry.anchors.push(x, head, z);
          entry.layouts.push(() => {
            const size = numberOr(
              evaluate(icon.size, map.getZoom(), subject),
              1
            );
            const w = sprite.width * size;
            const h = sprite.height * size;
            // icon centred on the stem's top as on the point in 2D
            return [w, h, 0, 0];
          });
          heads.set(key, entry);
        }
      }
      if (label) {
        const referenceSize = numberOr(evaluate(label.size, zoom, subject), 16);
        const sprite = labelSprite(label, referenceSize, pixelRatio);
        buildTextures.push(sprite.texture);
        pending?.labels.push(labels.length);
        labels.push({
          feature: pin.feature,
          texture: sprite.texture,
          anchor: [x, head, z],
          layout: () => {
            const now = map.getZoom();
            const size = numberOr(
              evaluate(label.size, now, subject),
              referenceSize
            );
            const k = size / referenceSize;
            const w = sprite.width * k;
            const h = sprite.height * k;
            const [ox, oy] = pairOr(
              evaluate(label.offset, now, subject),
              [0, 0]
            );
            const [sx, sy] = anchorShift(label.anchor, w, h);
            // text-offset in ems, y down on the screen; the quad offset is y up
            return [w, h, ox * size + sx, -(oy * size + sy)];
          },
        });
      }
    }
    const addBillboards = (
      texture: THREE.Texture,
      anchors: number[],
      layouts: QuadLayout[],
      drawPasses: Pass[] = passes
    ) => {
      const geometry = billboardGeometry(anchors);
      const set = { geometry, layouts };
      layoutBillboards(set);
      billboards.push(set);
      for (const pass of drawPasses) {
        add(new THREE.Mesh(geometry, billboardMaterial(shared, texture, pass)));
      }
      return geometry;
    };
    const headGeometries = new Map<string, THREE.BufferGeometry>();
    const labelGeometries: THREE.BufferGeometry[] = [];
    const stemGeometries = new Map<string, LineSegmentsGeometry>();
    const stemDistances = new Map<string, THREE.InstancedInterleavedBuffer>();
    // Bodenring under the dots: full where seen, pale behind buildings
    const ringPasses = [
      { depthFunc: THREE.LessEqualDepth, opacity: RING_OPACITY },
      { depthFunc: THREE.GreaterDepth, opacity: RING_GHOST_OPACITY },
    ];
    for (const [css, { positions, indices }] of rings) {
      const geometry = new THREE.BufferGeometry()
        .setAttribute(
          "position",
          new THREE.Float32BufferAttribute(positions, 3)
        )
        .setIndex(indices);
      for (const pass of ringPasses) {
        add(
          new THREE.Mesh(
            geometry,
            new THREE.MeshBasicMaterial({
              color: new THREE.Color(css),
              transparent: true,
              opacity: pass.opacity,
              depthTest: true,
              depthFunc: pass.depthFunc,
              depthWrite: false,
              side: THREE.DoubleSide,
              toneMapped: false,
            })
          )
        );
      }
    }
    for (const [css, { anchors, layouts }] of dots) {
      addBillboards(discFor(css), anchors, layouts, groundPasses);
    }
    for (const [css, positions] of stems) {
      const geometry = new LineSegmentsGeometry().setPositions(positions);
      stemGeometries.set(css, geometry);
      if (settings.ring) {
        // dash distances per segment from its ground (0) to its head, so
        // every stem starts with a dash at the ground; liftHeads keeps the end
        const count = positions.length / 6;
        const distances = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
          distances[i * 2 + 1] = positions[i * 6 + 4] - positions[i * 6 + 1];
        }
        const buffer = new THREE.InstancedInterleavedBuffer(distances, 2, 1);
        geometry.setAttribute(
          "instanceDistanceStart",
          new THREE.InterleavedBufferAttribute(buffer, 1, 0)
        );
        geometry.setAttribute(
          "instanceDistanceEnd",
          new THREE.InterleavedBufferAttribute(buffer, 1, 1)
        );
        stemDistances.set(css, buffer);
        // behind buildings the stem shows through pale and dashed
        add(
          new LineSegments2(
            geometry,
            new LineMaterial({
              color: new THREE.Color(css),
              linewidth: 2,
              transparent: true,
              opacity: RING_GHOST_OPACITY,
              dashed: true,
              dashSize: RING_STEM_DASH_M,
              gapSize: RING_STEM_GAP_M,
              depthTest: true,
              depthFunc: THREE.GreaterDepth,
              depthWrite: false,
              worldUnits: false,
            })
          )
        );
      }
      for (const pass of groundPasses) {
        add(
          new LineSegments2(
            geometry,
            new LineMaterial({
              color: new THREE.Color(css),
              linewidth: 2,
              transparent: true,
              opacity: pass.opacity,
              depthTest: pass.depthTest,
              depthFunc: pass.depthFunc,
              depthWrite: false,
              worldUnits: false,
            })
          )
        );
      }
    }
    for (const [key, { sprite, anchors, layouts, features }] of heads) {
      const geometry = addBillboards(sprite.texture, anchors, layouts);
      headGeometries.set(key, geometry);
      targets.billboards.set(geometry, features);
    }
    for (const { texture, anchor, layout, feature } of labels) {
      const geometry = addBillboards(texture, anchor, [layout]);
      labelGeometries.push(geometry);
      targets.billboards.set(geometry, [feature]);
    }
    const quadOf = (
      geometry: THREE.BufferGeometry | undefined,
      quad: number
    ): LiftedPin["quads"][number] | null =>
      geometry
        ? {
            attribute: geometry.getAttribute(
              "position"
            ) as THREE.BufferAttribute,
            sizes: geometry.getAttribute("aSize") as THREE.BufferAttribute,
            offsets: geometry.getAttribute("aOffset") as THREE.BufferAttribute,
            quad,
          }
        : null;
    for (const pending of pendingLifts) {
      const quads: LiftedPin["quads"] = [];
      for (const [key, quad] of pending.heads) {
        const entry = quadOf(headGeometries.get(key), quad);
        if (entry) quads.push(entry);
      }
      for (const index of pending.labels) {
        const entry = quadOf(labelGeometries[index], 0);
        if (entry) quads.push(entry);
      }
      const [css, segment] = pending.stem;
      const start = stemGeometries.get(css)?.getAttribute("instanceStart") as
        | THREE.InterleavedBufferAttribute
        | undefined;
      lifted.push({
        x: pending.x,
        z: pending.z,
        ground: pending.ground,
        roof: pending.roof,
        y: Number.NaN,
        quads,
        stem: start
          ? {
              buffer: start.data,
              segment,
              distances: stemDistances.get(css) ?? null,
            }
          : null,
        solid: pending.solid,
      });
    }
    if (casterPins.length) castersDirty = true;
    syncCasterHost();
    syncSelection();
    report();
    map.triggerRepaint();
  };

  /** MapLibre's ground under the pins changed since the build */
  const groundMoved = () => {
    if (!groundSamples.length) return false;
    const ground = createGroundSampler(map);
    return groundSamples.some(({ lng, lat, g }) => {
      const now = ground(lng, lat);
      if (now === null) return false;
      return g === null || Math.abs(now - g) > GROUND_DRIFT_M;
    });
  };

  const iconsArrived = () =>
    [...missingIcons].some((name) => styleImage(map, name) !== null);

  const refresh = () => {
    if (!active) return;
    const next = findFeeds();
    if (feedsKey(next) !== feedsKey(feeds)) feeds = next;
    collect();
    fade();
    if (!marker) report();
    if (pinsSignature !== builtSignature || groundMoved() || iconsArrived()) {
      build();
      return;
    }
    if (!pins.length || settings.heightMode === "fixed") return;
    // new mesh tiles: rebuild once the tile set rests, and not too often
    const mesh = surface.signature();
    if (mesh === builtMesh) return;
    const now = performance.now();
    if (mesh !== meshSeen) {
      meshSeen = mesh;
      meshSeenAt = now;
    }
    const wait =
      Math.max(meshSeenAt + MESH_SETTLE_MS, meshBuiltAt + MESH_REBUILD_GAP_MS) -
      now;
    if (wait <= 0) {
      build();
      return;
    }
    // a still map fires no further idle: look again once the wait is over
    window.clearTimeout(meshTimer);
    meshTimer = window.setTimeout(refresh, wait + 16);
  };

  // new tiles, a moved camera and finer ground all end in an idle map
  const onIdle = () => refresh();
  // a catalog layer added or removed, or a style diff undid the fade
  const onStyleData = () => {
    if (!active) return;
    const next = findFeeds();
    if (feedsKey(next) !== feedsKey(feeds)) {
      feeds = next;
      report();
    }
    fade();
  };
  map.on("idle", onIdle);
  map.on("styledata", onStyleData);

  const disposeTextures = () => {
    for (const sprite of iconSprites.values()) sprite.texture.dispose();
    for (const texture of discTextures.values()) texture.dispose();
    iconSprites.clear();
    discTextures.clear();
    iconColours.clear();
    solidIcons.clear();
  };

  return {
    setSelection(next: PolygonSelection) {
      selection = next;
      syncSelection();
      map.triggerRepaint();
    },
    pick(point: Point) {
      if (!active || !pickCamera || !root.parent) return;
      const hit = pickPin(
        targets,
        pickCamera,
        root.matrixWorld,
        shared.uCenterW.value,
        point,
        map.getCanvas(),
        settings.occlusion === "hidden"
          ? () => getSharedThreeSurfaceRuntimes(map)
          : undefined
      );
      if (
        hit &&
        map.getLayer(hit.feature.layer.id) &&
        isSelectableHit(hit.feature)
      )
        return hit;
    },
    setActive(next: boolean) {
      if (next === active) return;
      active = next;
      if (!next) {
        clear();
        syncCasterHost();
        unfade();
        pins = [];
        pinsSignature = "";
        builtSignature = "";
        waiting = 0;
        report();
        map.triggerRepaint();
        return;
      }
      feeds = findFeeds();
      refresh();
      map.triggerRepaint();
    },
    setSettings(next: PointPinSettings) {
      const labelsChanged = next.labels !== settings.labels;
      // a new heading only turns the heads, drawn per frame
      const headingOnly = (
        Object.keys(next) as Array<keyof PointPinSettings>
      ).every((key) => key === "heading" || next[key] === settings[key]);
      settings = next;
      if (!active) return;
      if (headingOnly) {
        map.triggerRepaint();
        return;
      }
      window.clearTimeout(settingsTimer);
      settingsTimer = window.setTimeout(() => {
        // labels on or off changes what a pin carries: collect again
        if (labelsChanged) collect();
        build();
      }, 120);
      map.triggerRepaint();
    },
    dispose() {
      active = false;
      window.clearTimeout(settingsTimer);
      map.off("idle", onIdle);
      map.off("styledata", onStyleData);
      map.off("moveend", onMoveEnd);
      clear();
      // no casters wanted any more: runtime out, registration gone
      syncCasterHost();
      map.off("render", syncCasterHost);
      casterMaterial.dispose();
      try {
        unfade();
      } catch {
        // the style may be gone already
      }
      disposeTextures();
      surface.dispose();
      overlay.dispose();
    },
  };
};
