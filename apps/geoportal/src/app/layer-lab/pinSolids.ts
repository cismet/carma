/**
 * 3D point symbols for catalog layers. The street sign ("bubble") prints
 * the label alongside the icon. Other shapes carry a separate name board.
 *
 * Units: 1 = the icon's height. The origin sits on the stem's top; the front
 * faces +z (south in the lab frame) before the heading turns it. Everything
 * draws unlit (the overlay has no lights): caps in the icon's colours, sides
 * in a darker edge colour (the mockup's `edgeOf`), which reads as thickness.
 */
import * as THREE from "three";
export type SolidForm =
  | "plate"
  | "flag"
  | "cube"
  | "drop3d"
  | "tipPlate"
  | "bubble";

export const SOLID_FORMS: readonly SolidForm[] = [
  "plate",
  "flag",
  "cube",
  "drop3d",
  "tipPlate",
  "bubble",
];

export const isSolidForm = (form: unknown): form is SolidForm =>
  (SOLID_FORMS as readonly unknown[]).includes(form);

// ── measures from the mockup, in icon heights ───────────────
const PLATE_DEPTH = 0.16;
const FLAG_DEPTH = 0.05;
const FLAG_HOIST = 0.12;
const BEVEL = 0.02;
const CORNER = 0.15;
// texture pixels per icon height
const TEXEL = 128;
// drop: round head radius, its centre this high above the tip
const DROP_R = 0.68;
const DROP_D = DROP_R * 1.75;
// Plakette mit Spitze
const TIP_W = 0.36;
const TIP_H = 0.24;
// the name hangs this many CSS px below the head
const NAME_GAP_PX = 2;
// board of the Schild: half its thickness
const SIGN_HALF_DEPTH = 0.06;
// print of the Schild drawn this much finer than its CSS px
const PRINT_SUPERSAMPLE = 4;
/**
 * Würfel (Thorsten 19.12.): one icon per cube, either on top or on the
 * side, never both ("just show either the top or the side view"): the top
 * carries it while it looks bigger than every side, a side while it looks
 * bigger than the top (`CUBE_SWITCH_BAND` fades between), judged from the
 * cube's centre so a face never splits. A side seen at a slant also goes
 * plain: cosine of the angle between face and view = how big the icon
 * appears, full from half its size (60° off head-on), plain at a third
 * (70°). With Richtung Fest (Thorsten 19.12.) the sides go together: all
 * four carry their icon, slanted ones too, or the top does.
 */
const CUBE_SIDE_READABLE = 0.5;
const CUBE_SIDE_PLAIN = 0.34;
/**
 * Top and side hand the icon over with a short fade (Thorsten 19.12.), not
 * a flip: half-width of the band in how big the faces appear; around the
 * switch (top and side alike at 45°) 0.074 is ±3° of view angle.
 */
const CUBE_SWITCH_BAND = 0.074;

/**
 * a Würfel face: icon only while it wins (top or side) and reads, else
 * `colour`; `allSides` 1 = every side face shows it (Richtung Fest);
 * `topTurn` quarter turns of the top's icon, clockwise seen from above
 * (Thorsten 19.12.: the top icon reads upright from the side the map is
 * looked at; 0 = its top edge to the north)
 */
const fadeSideIcon = (
  material: THREE.MeshBasicMaterial,
  colour: string,
  allSides: { value: number },
  topTurn: { value: number }
) => {
  const body = { value: new THREE.Color(colour) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCubeBody = body;
    shader.uniforms.uCubeAllSides = allSides;
    shader.uniforms.uCubeTopTurn = topTurn;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uCubeTopTurn;
varying vec3 vCubeView;
varying vec3 vCubeNormal;
varying float vCubeTopFace;
varying float vCubeTop;
varying float vCubeSide;
varying float vCubeOwn;`
      )
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
#ifdef USE_MAP
  // the top (u east, v north): the picture turned clockwise seen from above
  // = sampled turned counter-clockwise about the face's middle
  if ( normal.y > 0.5 ) {
    float cubeTurn = uCubeTopTurn * 1.5707963;
    vMapUv = vec2( 0.5 ) + mat2( cos( cubeTurn ), sin( cubeTurn ), -sin( cubeTurn ), cos( cubeTurn ) ) * ( vMapUv - vec2( 0.5 ) );
  }
#endif`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
  vCubeView = mvPosition.xyz;
  vCubeNormal = normalMatrix * normal;
  // from the cube's centre (box spans y 0..1): the same for every pixel of a face
  vec3 cubeEye = normalize( -( modelViewMatrix * vec4( 0.0, 0.5, 0.0, 1.0 ) ).xyz );
  vCubeTop = abs( dot( normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) ), cubeEye ) );
  vCubeSide = max(
    abs( dot( normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) ), cubeEye ) ),
    abs( dot( normalize( normalMatrix * vec3( 0.0, 0.0, 1.0 ) ), cubeEye ) )
  );
  vCubeOwn = abs( dot( normalize( normalMatrix * normal ), cubeEye ) );
  vCubeTopFace = step( 0.5, normal.y );`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uCubeBody;
uniform float uCubeAllSides;
varying vec3 vCubeView;
varying vec3 vCubeNormal;
varying float vCubeTopFace;
varying float vCubeTop;
varying float vCubeSide;
varying float vCubeOwn;`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
  float cubeFacing = abs( dot( normalize( vCubeNormal ), normalize( -vCubeView ) ) );
  // one icon per cube: top while bigger than every side, a side while bigger than the top, a short fade between
  float cubeWins = smoothstep(
    -${CUBE_SWITCH_BAND.toFixed(3)},
    ${CUBE_SWITCH_BAND.toFixed(3)},
    vCubeTopFace > 0.5
      ? vCubeTop - vCubeSide
      : ( uCubeAllSides > 0.5 ? vCubeSide : vCubeOwn ) - vCubeTop
  );
  // Fest: a side keeps its icon however slanted; the top still fades
  float cubeReads = uCubeAllSides > 0.5 && vCubeTopFace < 0.5
    ? 1.0
    : smoothstep( ${CUBE_SIDE_PLAIN.toFixed(3)}, ${CUBE_SIDE_READABLE.toFixed(
          3
        )}, cubeFacing );
  // the plain body darkens with the material colour (daylight), like the icon
  diffuseColor.rgb = mix( uCubeBody * diffuse, diffuseColor.rgb, cubeWins * cubeReads );`
      );
  };
  material.customProgramCacheKey = () => "carma-lab-cube-side-v6";
  return material;
};

// ── colours ──────────────────────────────────────────────────

const srgbOf = (css: string): [number, number, number] => {
  const rgb = { r: 0, g: 0, b: 0 };
  new THREE.Color(css).getRGB(rgb, THREE.SRGBColorSpace);
  return [rgb.r, rgb.g, rgb.b];
};

/** mixes two colours in sRGB, as the mockup does */
const mixSrgb = (a: string, b: string, t: number) => {
  const [ar, ag, ab] = srgbOf(a);
  const [br, bg, bb] = srgbOf(b);
  return `#${new THREE.Color()
    .setRGB(
      ar + (br - ar) * t,
      ag + (bg - ag) * t,
      ab + (bb - ab) * t,
      THREE.SRGBColorSpace
    )
    .getHexString()}`;
};

const luminance = (css: string) => {
  const [r, g, b] = srgbOf(css);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** edge colour from a face colour: darker, lighter for near-black faces */
export const edgeOf = (css: string) =>
  luminance(css) < 0.12
    ? mixSrgb(css, "#ffffff", 0.32)
    : mixSrgb(css, "#000000", 0.32);

// ── text ─────────────────────────────────────────────────────

/** CSS font of a MapLibre `text-font` stack ("Open Sans Semibold" -> 600 "Open Sans") */
export const cssFont = (stack: string[], px: number) => {
  const first = stack[0] ?? "Open Sans Regular";
  const weights: Array<[RegExp, number]> = [
    [/\b(extra ?bold|black|heavy)\b/i, 800],
    [/\bsemi ?bold\b/i, 600],
    [/\bbold\b/i, 700],
    [/\bmedium\b/i, 500],
    [/\blight\b/i, 300],
  ];
  const weight = weights.find(([pattern]) => pattern.test(first))?.[1] ?? 400;
  const italic = /\bitalic\b/i.test(first) ? "italic " : "";
  const family = first
    .replace(
      /\b(extra ?bold|black|heavy|semi ?bold|bold|medium|light|regular|italic)\b/gi,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
  return `${italic}${weight} ${px}px "${
    family || "Open Sans"
  }", "Helvetica Neue", Arial, sans-serif`;
};

/** text width in CSS px in a CSS font */
export const textMeasure = (font: string, px: number) => {
  const context = document.createElement("canvas").getContext("2d");
  if (context) context.font = font;
  return (text: string) =>
    context ? context.measureText(text).width : text.length * px * 0.55;
};

/**
 * Lines as MapLibre breaks a label: at `maxWidth` into lines of similar
 * length (one line if it fits or is one word).
 */
export const breakLines = (
  text: string,
  maxWidth: number,
  widthOf: (text: string) => number
): string[] => {
  const words = text.split(/\s+/).filter(Boolean);
  const total = widthOf(text);
  if (total <= maxWidth || words.length < 2) return [text];
  const target = total / Math.ceil(total / maxWidth);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && widthOf(next) > target * 1.1) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
};

// ── icons ────────────────────────────────────────────────────

export type SolidIcon = {
  /** the sprite image, native pixels */
  image: HTMLCanvasElement;
  /** width / height */
  aspect: number;
  /** the icon's own colour */
  colour: string;
  /**
   * outline in icon heights (origin bottom left, y up) for icons that do
   * not fill their field (the hexagons), else null
   */
  outline: Array<[number, number]> | null;
};

/** convex hull (monotone chain) of points [x, y] */
const convexHull = (points: Array<[number, number]>) => {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (
    o: [number, number],
    a: [number, number],
    b: [number, number]
  ) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Array<[number, number]>) => {
    const hull: Array<[number, number]> = [];
    for (const q of list) {
      while (
        hull.length >= 2 &&
        cross(hull[hull.length - 2], hull[hull.length - 1], q) <= 0
      )
        hull.pop();
      hull.push(q);
    }
    hull.pop();
    return hull;
  };
  return half(points).concat(half([...points].reverse()));
};

/** outline of the opaque pixels, null where the icon fills its field */
const shapeOutline = (
  pixels: ArrayLike<number>,
  width: number,
  height: number
): Array<[number, number]> | null => {
  const points: Array<[number, number]> = [];
  let x0 = width;
  let x1 = -1;
  let y0 = height;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] >= 128) {
        if (left < 0) left = x;
        right = x;
      }
    }
    if (left < 0) continue;
    x0 = Math.min(x0, left);
    x1 = Math.max(x1, right);
    y0 = Math.min(y0, y);
    y1 = y;
    points.push([left, y], [left, y + 1], [right + 1, y], [right + 1, y + 1]);
  }
  if (x1 < 0 || ((x1 - x0 + 1) / width > 0.97 && (y1 - y0 + 1) / height > 0.97))
    return null;
  const hull = convexHull(
    points.map(([x, y]): [number, number] => [x / height, 1 - y / height])
  );
  const out: Array<[number, number]> = [];
  for (const q of hull) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1.5 / height)
      out.push(q);
  }
  return out;
};

export const solidIcon = (
  image: HTMLCanvasElement,
  pixels: ArrayLike<number>,
  colour: string
): SolidIcon => ({
  image,
  aspect: image.width / Math.max(1, image.height),
  colour,
  outline: shapeOutline(pixels, image.width, image.height),
});

// ── names ────────────────────────────────────────────────────

export type SolidName = {
  text: string;
  /** label size in CSS px at the build's zoom */
  px: number;
  /** MapLibre `text-font` stack */
  font: string[];
  /** `text-max-width`, ems */
  maxWidth: number;
  /** `text-line-height`, ems */
  lineHeight: number;
  /** text colour */
  colour: string;
  /** board colour: the label's halo, white where it has none */
  board: string;
};

// ── render passes ────────────────────────────────────────────

/** how one pass of the heads meets the depth of mesh, buildings and ground */
export type SolidPass = {
  depthFunc: THREE.DepthModes;
  depthWrite: boolean;
  colorWrite: boolean;
  opacity: number;
};

export type SolidHead = {
  /** origin on the stem's top, 1 = icon height, front +z */
  object: THREE.Group;
  /** name hangers: their scale follows label size against icon size */
  names: THREE.Object3D[];
};

type Drawable = THREE.Mesh | THREE.LineSegments;
type MaterialSlot = THREE.Material | THREE.Material[];

// ── helpers ──────────────────────────────────────────────────

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
};

/** mirror image of a canvas: on a back face it reads the right way round */
const mirrored = (canvas: HTMLCanvasElement) => {
  const copy = canvasOf(canvas.width, canvas.height);
  const context = copy.getContext("2d");
  if (context) {
    context.translate(canvas.width, 0);
    context.scale(-1, 1);
    context.drawImage(canvas, 0, 0);
  }
  return copy;
};

/** rectangle with one radius per corner: [bottom left, bottom right, top right, top left] */
const roundedRect = (
  x0: number,
  y0: number,
  w: number,
  h: number,
  [bl, br, tr, tl]: [number, number, number, number]
) => {
  const shape = new THREE.Shape();
  const x1 = x0 + w;
  const y1 = y0 + h;
  shape.moveTo(x0 + bl, y0);
  shape.lineTo(x1 - br, y0);
  if (br) shape.quadraticCurveTo(x1, y0, x1, y0 + br);
  shape.lineTo(x1, y1 - tr);
  if (tr) shape.quadraticCurveTo(x1, y1, x1 - tr, y1);
  shape.lineTo(x0 + tl, y1);
  if (tl) shape.quadraticCurveTo(x0, y1, x0, y1 - tl);
  shape.lineTo(x0, y0 + bl);
  if (bl) shape.quadraticCurveTo(x0, y0, x0 + bl, y0);
  return shape;
};

/**
 * Drop (map marker), measures of the former flat marker: round head of
 * radius DROP_R, its centre DROP_D above the tip, tip at the origin. k < 1
 * shrinks it around the head's centre; the flanks are tangents to the head,
 * so that is the outline moved inwards by (1 - k) x DROP_R.
 */
const dropOutline = (k = 1) => {
  const r = DROP_R * k;
  const d = DROP_D * k;
  const spread = Math.acos(r / d);
  const steps = 48;
  const points = [new THREE.Vector2(0, DROP_D - d)];
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + spread + (i / steps) * (2 * Math.PI - 2 * spread);
    points.push(new THREE.Vector2(r * Math.cos(a), DROP_D + r * Math.sin(a)));
  }
  return new THREE.Shape(points);
};

/**
 * Rounded rectangle above a downward tip (Plakette mit Spitze,
 * Sprechblase): tip at the origin, rectangle from x0 to x0 + w, bottom edge
 * at tipH, height h, corner radius r, tip tipW wide.
 */
const pointedRect = (
  x0: number,
  w: number,
  h: number,
  r: number,
  tipW: number,
  tipH: number
) => {
  const shape = new THREE.Shape();
  const x1 = x0 + w;
  const y0 = tipH;
  const y1 = tipH + h;
  shape.moveTo(0, 0);
  shape.lineTo(tipW / 2, y0);
  shape.lineTo(x1 - r, y0);
  shape.quadraticCurveTo(x1, y0, x1, y0 + r);
  shape.lineTo(x1, y1 - r);
  shape.quadraticCurveTo(x1, y1, x1 - r, y1);
  shape.lineTo(x0 + r, y1);
  shape.quadraticCurveTo(x0, y1, x0, y1 - r);
  shape.lineTo(x0, y0 + r);
  shape.quadraticCurveTo(x0, y0, x0 + r, y0);
  shape.lineTo(-tipW / 2, y0);
  return shape;
};

/** the icon drawn H high, its width by its aspect */
const drawIcon = (
  context: CanvasRenderingContext2D,
  icon: SolidIcon,
  x: number,
  y: number,
  h: number
) => {
  context.drawImage(icon.image, x, y, h * icon.aspect, h);
};

type At = (x: number, y: number) => [number, number];

/** the icon fitted whole into a square of side `size` around (cx, cy) */
const paintIconIn = (
  context: CanvasRenderingContext2D,
  at: At,
  k: number,
  icon: SolidIcon,
  cx: number,
  cy: number,
  size = 1
) => {
  const ih = size / Math.max(1, icon.aspect);
  const iw = ih * icon.aspect;
  const [x, y] = at(cx - iw / 2, cy + ih / 2);
  drawIcon(context, icon, x, y, ih * k);
};

// ── the kit: builds heads, owns every GPU resource of one build ──

export const createSolidKit = () => {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  // every drawable of every head, with the material it was built with
  const parts: Array<{ object: Drawable; base: MaterialSlot }> = [];
  // per base material, one variant per pass index
  const variants = new Map<THREE.Material, THREE.Material[]>();
  // every material's colour as built; the daylight scales a copy of it
  const builtColours = new Map<THREE.Material, THREE.Color>();
  let daylight = 1;
  // Würfel faces of this kit: 1 = icons on all sides or the top (Fest)
  const cubeAllSides = { value: 0 };
  // quarter turns of every Würfel top icon of this kit (0..3)
  const cubeTopTurn = { value: 0 };

  const colourOf = (material: THREE.Material) =>
    (material as THREE.Material & { color?: THREE.Color }).color;

  /** the kit owns `item`; its colour (`from`'s as built) times the daylight */
  const own = <M extends THREE.Material>(
    item: M,
    from: THREE.Material = item
  ): M => {
    const colour = colourOf(item);
    if (colour) {
      const built = builtColours.get(from) ?? colour.clone();
      builtColours.set(item, built);
      colour.copy(built).multiplyScalar(daylight);
    }
    materials.push(item);
    return item;
  };
  // the icon part per form and icon, cloned per pin
  const templates = new Map<string, THREE.Object3D>();
  let sphere: THREE.SphereGeometry | null = null;
  let box: THREE.BoxGeometry | null = null;
  let boxEdges: THREE.EdgesGeometry | null = null;

  const geometry = <G extends THREE.BufferGeometry>(item: G): G => {
    geometries.push(item);
    return item;
  };

  const texture = (
    canvas: HTMLCanvasElement,
    repeat?: THREE.Vector2,
    offset?: THREE.Vector2
  ) => {
    const item = new THREE.CanvasTexture(canvas);
    item.colorSpace = THREE.SRGBColorSpace;
    item.anisotropy = 4;
    if (repeat) item.repeat.copy(repeat);
    if (offset) item.offset.copy(offset);
    textures.push(item);
    return item;
  };

  const basic = (
    parameters: THREE.MeshBasicMaterialParameters
  ): THREE.MeshBasicMaterial => {
    return own(
      new THREE.MeshBasicMaterial({
        toneMapped: false,
        ...parameters,
      })
    );
  };

  /** plate geometry: extruded, bevelled, centred on z = 0 */
  const extruded = (shape: THREE.Shape, depth: number) =>
    geometry(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: BEVEL,
        bevelSize: BEVEL,
        bevelOffset: -BEVEL,
        bevelSegments: 2,
        curveSegments: 8,
      }).translate(0, 0, -depth / 2)
    );

  /**
   * Back face of a plate: the size of the back cap, just behind it, the
   * mirrored picture, so it reads the right way round from behind.
   */
  const backFace = (
    inner: THREE.Shape,
    picture: HTMLCanvasElement,
    repeat: THREE.Vector2,
    offset: THREE.Vector2,
    depth: number
  ) => {
    const back = new THREE.Mesh(
      geometry(new THREE.ShapeGeometry(inner, 8)),
      basic({
        map: texture(mirrored(picture), repeat, offset),
        side: THREE.BackSide,
      })
    );
    back.position.z = -depth / 2 - BEVEL - 0.004;
    return back;
  };

  /**
   * 3D plate with the icon on front and back (mockup `boardMesh`).
   * "bottom": bottom edge centre at the origin (Plakette on the stem);
   * icons with their own outline (hexagons) get a plate of that outline,
   * the rest a rounded board. "topLeft": top left corner at the origin,
   * hanging right and down (flag on the mast, always a rectangle).
   */
  const iconPlate = (
    icon: SolidIcon,
    anchor: "bottom" | "topLeft",
    hoist = 0,
    depth = PLATE_DEPTH
  ) => {
    const hoistPx = Math.round(TEXEL * hoist);
    const widthPx = hoistPx + Math.round(TEXEL * icon.aspect);
    const picture = canvasOf(widthPx, TEXEL);
    const context = picture.getContext("2d");
    if (context) {
      context.imageSmoothingQuality = "high";
      context.fillStyle = icon.colour;
      context.fillRect(0, 0, widthPx, TEXEL);
      drawIcon(context, icon, hoistPx, 0, TEXEL);
    }
    const w = widthPx / TEXEL;
    const r = CORNER;
    const b = BEVEL;
    const [x0, y0, corners]: [
      number,
      number,
      [number, number, number, number]
    ] = anchor === "bottom" ? [-w / 2, 0, [r, r, r, r]] : [0, -1, [b, r, r, b]];
    const outline =
      anchor === "bottom" && icon.outline
        ? icon.outline.map(([x, y]) => new THREE.Vector2(x + x0, y + y0))
        : null;
    const shape = outline
      ? new THREE.Shape(outline)
      : roundedRect(x0, y0, w, 1, corners);
    const repeat = new THREE.Vector2(1 / w, 1);
    const offset = new THREE.Vector2(-x0 / w, -y0);
    const group = new THREE.Group();
    group.add(
      new THREE.Mesh(extruded(shape, depth), [
        basic({ map: texture(picture, repeat, offset) }),
        basic({ color: edgeOf(icon.colour) }),
      ])
    );
    let inner: THREE.Shape;
    if (outline) {
      const cx = outline.reduce((sum, p) => sum + p.x, 0) / outline.length;
      const cy = outline.reduce((sum, p) => sum + p.y, 0) / outline.length;
      const k = 1 - (2 * b) / Math.min(w, 1);
      inner = new THREE.Shape(
        outline.map(
          (p) => new THREE.Vector2(cx + (p.x - cx) * k, cy + (p.y - cy) * k)
        )
      );
    } else {
      inner = roundedRect(
        x0 + b,
        y0 + b,
        w - 2 * b,
        1 - 2 * b,
        corners.map((k) => Math.max(0, k - b)) as [
          number,
          number,
          number,
          number
        ]
      );
    }
    group.add(backFace(inner, picture, repeat, offset, depth));
    return group;
  };

  /**
   * Plate of any outline (icon heights), as thick as the Plakette, the face
   * in the icon's colour; `paint(context, at, k)` draws on it, `at(x, y)`
   * turns outline coordinates (y up) into picture pixels, k = pixels per
   * icon height (mockup `shapedPlate`).
   */
  const shapedPlate = (
    icon: SolidIcon,
    shape: THREE.Shape,
    paint: (context: CanvasRenderingContext2D, at: At, k: number) => void,
    innerShape?: THREE.Shape
  ) => {
    const k = TEXEL;
    const b = BEVEL;
    const points = shape.getPoints(8);
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const picture = canvasOf(k * (maxX - minX), k * (maxY - minY));
    // picture area in icon heights, its top left at (minX, maxY)
    const W = picture.width / k;
    const H = picture.height / k;
    const context = picture.getContext("2d");
    if (context) {
      context.imageSmoothingQuality = "high";
      context.fillStyle = icon.colour;
      context.fillRect(0, 0, picture.width, picture.height);
      paint(context, (x, y) => [(x - minX) * k, (maxY - y) * k], k);
    }
    const repeat = new THREE.Vector2(1 / W, 1 / H);
    const offset = new THREE.Vector2(-minX / W, -(maxY - H) / H);
    const group = new THREE.Group();
    group.add(
      new THREE.Mesh(extruded(shape, PLATE_DEPTH), [
        basic({ map: texture(picture, repeat, offset) }),
        basic({ color: edgeOf(icon.colour) }),
      ])
    );
    let inner = innerShape;
    if (!inner) {
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const kx = 1 - (2 * b) / (maxX - minX);
      const ky = 1 - (2 * b) / (maxY - minY);
      inner = new THREE.Shape(
        points.map(
          (p) => new THREE.Vector2(cx + (p.x - cx) * kx, cy + (p.y - cy) * ky)
        )
      );
    }
    group.add(backFace(inner, picture, repeat, offset, PLATE_DEPTH));
    return group;
  };

  const dropHead = (icon: SolidIcon) =>
    shapedPlate(
      icon,
      dropOutline(),
      (context, at, k) => paintIconIn(context, at, k, icon, 0, DROP_D),
      dropOutline(1 - BEVEL / DROP_R)
    );

  /** Plakette mit Spitze: board in the icon's field, a short tip below */
  const tipPlateHead = (icon: SolidIcon) => {
    const w = icon.aspect;
    return shapedPlate(
      icon,
      pointedRect(-w / 2, w, 1, CORNER, TIP_W, TIP_H),
      (context, at, k) => {
        const [x, y] = at(-w / 2, TIP_H + 1);
        drawIcon(context, icon, x, y, k);
      }
    );
  };

  /**
   * Sprechblase, measures of the former 2D idea: box in the icon's colour
   * with the icon and the name in white, pointer under the icon. Without a
   * name only the icon in the box.
   */
  const bubbleHead = (
    icon: SolidIcon,
    iconPx: number,
    name: SolidName | null
  ) => {
    const s = iconPx;
    const p = Math.max(3, Math.round(s * 0.11)) / s;
    const gap = Math.round(s * 0.22) / s;
    const r = Math.round(s * 0.2) / s;
    const tipW = Math.round(s * 0.36) / s;
    const tipH = Math.round(s * 0.26) / s;
    let lines: string[] = [];
    let textW = 0;
    let lineH = 0;
    let font = "";
    if (name) {
      font = cssFont(name.font, name.px);
      const widthOf = textMeasure(font, name.px);
      lines = breakLines(name.text, name.maxWidth * name.px, widthOf);
      textW = Math.ceil(Math.max(...lines.map(widthOf))) / s;
      lineH = (name.lineHeight * name.px) / s;
    }
    const x0 = -(p + 0.5);
    const w = 1 + 2 * p + (name ? gap + textW + p + 2 / s : 0);
    const h = Math.max(1, lines.length * lineH) + 2 * p;
    return shapedPlate(
      icon,
      pointedRect(x0, w, h, r, tipW, tipH),
      (context, at, k) => {
        paintIconIn(context, at, k, icon, 0, tipH + h / 2);
        if (!name) return;
        context.font = cssFont(name.font, (name.px / s) * k);
        context.fillStyle = "#ffffff";
        context.textAlign = "left";
        context.textBaseline = "middle";
        const top = tipH + h / 2 + (lines.length * lineH) / 2;
        lines.forEach((line, index) => {
          const [x, y] = at(0.5 + gap, top - lineH * (index + 0.5));
          context.fillText(line, x, y + k / s);
        });
      }
    );
  };

  /**
   * Würfel: icon on the four sides and on top, shown on the top or the
   * side facing the camera, never both; bottom in the icon's colour
   */
  const cubeHead = (icon: SolidIcon) => {
    box ??= geometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    boxEdges ??= geometry(new THREE.EdgesGeometry(box));
    const picture = canvasOf(TEXEL, TEXEL);
    const context = picture.getContext("2d");
    if (context) {
      context.imageSmoothingQuality = "high";
      context.fillStyle = icon.colour;
      context.fillRect(0, 0, TEXEL, TEXEL);
      // fields that are not square: fitted whole into the square
      const ih = TEXEL / Math.max(1, icon.aspect);
      drawIcon(
        context,
        icon,
        (TEXEL - ih * icon.aspect) / 2,
        (TEXEL - ih) / 2,
        ih
      );
    }
    const face = fadeSideIcon(
      basic({ map: texture(picture) }),
      icon.colour,
      cubeAllSides,
      cubeTopTurn
    );
    const bottom = basic({ color: icon.colour });
    const edgeMaterial = own(
      new THREE.LineBasicMaterial({
        color: edgeOf(icon.colour),
        toneMapped: false,
      })
    );
    const group = new THREE.Group();
    group.add(
      // BoxGeometry faces: +x, -x, +y (top), -y, +z, -z
      new THREE.Mesh(box, [face, face, face, bottom, face, face]),
      new THREE.LineSegments(boxEdges, edgeMaterial)
    );
    return group;
  };

  /**
   * Fahne: knob in the pin's colour on the stem's top, the cloth with the
   * icon hanging right of the mast from just below the knob.
   */
  const flagHead = (icon: SolidIcon, knobRadius: number) => {
    sphere ??= geometry(new THREE.SphereGeometry(1, 24, 16));
    const knob = new THREE.Mesh(sphere, basic({ color: icon.colour }));
    knob.scale.setScalar(knobRadius);
    const cloth = iconPlate(icon, "topLeft", FLAG_HOIST, FLAG_DEPTH);
    cloth.position.y = -0.6 * knobRadius;
    const group = new THREE.Group();
    group.add(knob, cloth);
    return group;
  };

  /**
   * Schild: thin board in the label's halo colour, the name printed flat on
   * front and back, readable from both sides. Origin: top edge centre.
   * Measures in icon heights at `iconPx`.
   */
  const boardSign = (name: SolidName, iconPx: number) => {
    const s = iconPx;
    const fpx = name.px;
    const font = cssFont(name.font, fpx);
    const widthOf = textMeasure(font, fpx);
    const lines = breakLines(name.text, name.maxWidth * fpx, widthOf);
    const padX = fpx * 0.5;
    const padY = fpx * 0.25;
    const radiusPx = fpx * 0.3;
    const lineH = name.lineHeight * fpx;
    const widthPx = Math.ceil(Math.max(...lines.map(widthOf))) + 2 * padX;
    const heightPx = Math.round(lines.length * lineH) + 2 * padY;
    const w = widthPx / s;
    const h = heightPx / s;
    const r = radiusPx / s;
    const half = SIGN_HALF_DEPTH;
    const board = new THREE.Mesh(
      geometry(
        new THREE.ExtrudeGeometry(roundedRect(-w / 2, -h, w, h, [r, r, r, r]), {
          depth: 2 * half,
          bevelEnabled: false,
          curveSegments: 6,
        }).translate(0, 0, -half)
      ),
      [basic({ color: name.board }), basic({ color: edgeOf(name.board) })]
    );
    // print: between the rounded corners, full height, text on board colour
    const printPx = widthPx - 2 * radiusPx;
    const picture = canvasOf(
      printPx * PRINT_SUPERSAMPLE,
      heightPx * PRINT_SUPERSAMPLE
    );
    const context = picture.getContext("2d");
    if (context) {
      context.scale(picture.width / printPx, picture.height / heightPx);
      context.fillStyle = name.board;
      context.fillRect(0, 0, printPx, heightPx);
      context.font = font;
      context.fillStyle = name.colour;
      context.textAlign = "center";
      context.textBaseline = "middle";
      const rowH = (heightPx - 2 * padY) / lines.length;
      lines.forEach((line, index) => {
        context.fillText(
          line,
          printPx / 2,
          padY + rowH * (index + 0.5) + fpx * 0.05
        );
      });
    }
    const plane = geometry(
      new THREE.PlaneGeometry(printPx / s, h).translate(0, -h / 2, 0)
    );
    const print = (canvas: HTMLCanvasElement, side: THREE.Side) =>
      basic({
        map: texture(canvas),
        side,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -4,
      });
    const front = new THREE.Mesh(plane, print(picture, THREE.FrontSide));
    front.position.z = half + 0.002;
    const back = new THREE.Mesh(
      plane,
      print(mirrored(picture), THREE.BackSide)
    );
    back.position.z = -half - 0.002;
    const group = new THREE.Group();
    group.add(board, front, back);
    return { object: group, w, h };
  };

  const register = (object: THREE.Object3D) => {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.frustumCulled = false;
        parts.push({ object: child, base: child.material as MaterialSlot });
      }
    });
  };

  const cached = (key: string, make: () => THREE.Object3D) => {
    let template = templates.get(key);
    if (!template) {
      template = make();
      templates.set(key, template);
    }
    return template.clone();
  };

  const variant = (
    base: THREE.Material,
    index: number,
    pass: SolidPass
  ): THREE.Material => {
    let list = variants.get(base);
    if (!list) {
      list = [];
      variants.set(base, list);
    }
    let item = list[index];
    if (!item) {
      item = base.clone();
      // clone() leaves shader hooks behind (the Würfel sides have one)
      item.onBeforeCompile = base.onBeforeCompile;
      item.customProgramCacheKey = base.customProgramCacheKey;
      item.depthTest = true;
      item.depthFunc = pass.depthFunc;
      item.depthWrite = pass.depthWrite;
      item.colorWrite = pass.colorWrite;
      item.opacity = base.opacity * pass.opacity;
      item.transparent = base.transparent || pass.opacity < 1;
      own(item, base);
      list[index] = item;
    }
    return item;
  };

  return {
    /**
     * One pin's head: the form with the icon, and the name below it (the
     * Sprechblase prints it inside).
     */
    head(
      form: SolidForm,
      icon: SolidIcon,
      iconKey: string,
      iconPx: number,
      name: SolidName | null
    ): SolidHead {
      const object = new THREE.Group();
      const names: THREE.Object3D[] = [];
      const gap = NAME_GAP_PX / iconPx;
      const hang = (y: number) => {
        const hanger = new THREE.Group();
        hanger.position.y = y;
        object.add(hanger);
        names.push(hanger);
        return hanger;
      };
      if (form === "bubble") {
        object.add(
          name
            ? bubbleHead(icon, iconPx, name)
            : cached(`bubble|${iconKey}|${iconPx.toFixed(2)}`, () =>
                bubbleHead(icon, iconPx, null)
              )
        );
      } else if (form === "flag") {
        const knobRadius = Math.max(3, 0.1 * iconPx) / iconPx;
        object.add(
          cached(`flag|${iconKey}|${iconPx.toFixed(2)}`, () =>
            flagHead(icon, knobRadius)
          )
        );
        const sign = name ? boardSign(name, iconPx) : null;
        if (sign) {
          // under the cloth, its left edge at the mast
          sign.object.position.x = sign.w / 2;
          hang(-0.6 * knobRadius - 1 - gap).add(sign.object);
        }
      } else if (form === "cube") {
        object.add(cached(`cube|${iconKey}`, () => cubeHead(icon)));
        // one name sign (Thorsten 19.12.: no second sign turned 90°)
        const sign = name ? boardSign(name, iconPx) : null;
        if (sign) hang(-gap).add(sign.object);
      } else {
        const make =
          form === "drop3d"
            ? () => dropHead(icon)
            : form === "tipPlate"
            ? () => tipPlateHead(icon)
            : () => iconPlate(icon, "bottom");
        object.add(cached(`${form}|${iconKey}`, make));
        const sign = name ? boardSign(name, iconPx) : null;
        if (sign) hang(-gap).add(sign.object);
      }
      register(object);
      return { object, names };
    },
    /**
     * Every head's colours times `factor` (1 = as built), so the heads
     * darken with the shadow simulation's daylight. A colour uniform only:
     * no shader rebuild.
     */
    setDaylight(factor: number) {
      if (Math.abs(factor - daylight) < 1e-3) return;
      daylight = factor;
      for (const [material, built] of builtColours) {
        colourOf(material)?.copy(built).multiplyScalar(factor);
      }
    },
    /** Würfel: icons on all four sides or the top (Fest), else one side or the top */
    setCubeAllSides(on: boolean) {
      cubeAllSides.value = on ? 1 : 0;
    },
    /** Würfel: the top icon's quarter turns, clockwise seen from above */
    setCubeTopTurn(quarters: number) {
      cubeTopTurn.value = ((Math.round(quarters) % 4) + 4) % 4;
    },
    /** every head's drawables switch to their material for pass `index` */
    usePass(index: number, pass: SolidPass) {
      for (const { object, base } of parts) {
        object.material = Array.isArray(base)
          ? base.map((item) => variant(item, index, pass))
          : variant(base, index, pass);
      }
    },
    dispose() {
      for (const item of geometries) item.dispose();
      for (const item of materials) item.dispose();
      for (const item of textures) item.dispose();
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
      parts.length = 0;
      variants.clear();
      builtColours.clear();
      templates.clear();
      sphere = null;
      box = null;
      boxEdges = null;
    },
  };
};

export type SolidKit = ReturnType<typeof createSolidKit>;
