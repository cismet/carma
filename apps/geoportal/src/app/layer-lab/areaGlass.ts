/**
 * LAYER LAB (throwaway): lab tab "Glaskörper", one 3D paradigm for vector
 * layers. Every area of every catalog layer in the map that fills polygons
 * stands in the city as a glass body: see-through walls, a glass lid,
 * glowing outline at the foot and the top and at the corners.
 *
 * Nothing is layer-specific: areas come from the layers' own vector tiles
 * (`querySourceFeatures`), each area takes the colour its own style paints
 * it with (`fill-color` of the topmost fill layer whose filter matches,
 * evaluated per feature), pieces cut at tile edges are joined per feature id
 * (or identical attributes). Vector tiles carry no heights: the lid stands
 * at a fixed height, or at the area's tallest object or highest surface
 * point plus an offset (surface model DOM1). Later the paradigm is meant to be
 * chosen per layer in its style metadata; for now the tab switches it for
 * all layers at once.
 */
import * as THREE from "three";
import type { Map as MaplibreMap, MapGeoJSONFeature } from "maplibre-gl";
import { isSelectableHit, registerClickHitProvider } from "@carma-mapping/engines/maplibre";
import { pickGlass, type GlassPart } from "./glassPicking";
import {
  isSelected,
  POLYGON_SELECTION,
  SELECTION_BLUE,
  selectionStrokes,
  tintsFill,
  type PolygonSelection,
} from "./polygonSelection";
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
import { featureCollection, union } from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { createLabOverlay, disposeTree, srgbVec } from "./labOverlay";
import { type PeakSpot } from "./surfacePeaks";
import { createMeshPeaks } from "./meshPeaks";
import { DEFAULT_GLASS } from "./layer3dConf";
import { createGroundSampler } from "./groundSampler";

type LngLatPair = [number, number];
type LocalPoint = { x: number; z: number; g: number };

export type GlassArea = {
  feature: MapGeoJSONFeature;
  /** catalog id of the layer the area comes from */
  layerId: string;
  /** the colour the layer's own style paints the area with, `#rrggbb` */
  colour: string;
  polygons: LngLatPair[][][];
};

const DENSIFY_M = 12;
const CORNER_TURN_RAD = (35 * Math.PI) / 180;
// rebuild once MapLibre's ground under the bodies moved this much
const GROUND_DRIFT_M = 1;
const GROUND_SAMPLES = 400;
// new mesh tiles rebuild the surface modes once the tile set rests this long
const MESH_SETTLE_MS = 800;
// and at most this often (after a jump tiles arrive for half a minute)
const MESH_REBUILD_GAP_MS = 2000;

const FEED_PREFIX = "carma-lab-glass-feed::";
export const LAB_FEED_METADATA_KEY = "carma-lab-feed";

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

/** the two colours of a glass set, both from the layer's fill colour */
export const glassColours = (fill: string) => {
  const base = new THREE.Color(fill);
  return {
    glass: fill,
    // glowing edges: the fill colour, much lighter
    glow: `#${base.clone().lerp(new THREE.Color("#ffffff"), 0.55).getHexString()}`,
  };
};

// ── data from the vector layers ──────────────────────────────

/** one fill layer of the style that can colour a feature */
type Painter = {
  layerId: string;
  catalogId: string;
  filter: FeatureFilter;
  colour: StylePropertyExpression;
  opacity: StylePropertyExpression;
};

/** one source + source-layer, its painters topmost first */
type Feed = {
  key: string;
  source: string;
  sourceLayer: string;
  painters: Painter[];
};

const fillSpec = (styleSpec as Record<string, Record<string, StylePropertySpecification>>)
  .paint_fill;

const toPainter = (
  layerId: string,
  catalogId: string,
  filter: unknown,
  paint: Record<string, unknown>
): Painter | null => {
  try {
    return {
      layerId,
      catalogId,
      filter: featureFilter(filter as Parameters<typeof featureFilter>[0]),
      colour: styleExpression.normalizePropertyExpression(
        (paint["fill-color"] ?? "#000000") as never,
        fillSpec["fill-color"]
      ),
      opacity: styleExpression.normalizePropertyExpression(
        (paint["fill-opacity"] ?? 1) as never,
        fillSpec["fill-opacity"]
      ),
    };
  } catch (error) {
    console.warn("[LAYER LAB glass] style layer not usable", layerId, error);
    return null;
  }
};

/**
 * Every fill layer of a catalog layer in the style, grouped per source +
 * source-layer. Hatch fills (`fill-pattern`) paint no colour and are left out.
 */
const findFeeds = (
  map: MaplibreMap,
  isCatalogLayer: (catalogId: string) => boolean
): Feed[] => {
  const byKey = new Map<string, Feed>();
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== "fill") continue;
    const metadata = layer.metadata as Record<string, unknown> | undefined;
    if (metadata?.[LAB_FEED_METADATA_KEY]) continue;
    const catalogId = metadata?.["carma-layer-id"];
    if (typeof catalogId !== "string" || !isCatalogLayer(catalogId)) continue;
    const sourceLayer = layer["source-layer"];
    if (typeof sourceLayer !== "string") continue;
    const paint = (layer.paint ?? {}) as Record<string, unknown>;
    if (paint["fill-pattern"] !== undefined) continue;
    const painter = toPainter(layer.id, catalogId, layer.filter, paint);
    if (!painter) continue;
    const key = `${layer.source}|${sourceLayer}`;
    let feed = byKey.get(key);
    if (!feed) {
      feed = { key, source: layer.source, sourceLayer, painters: [] };
      byKey.set(key, feed);
    }
    // style order is bottom to top; the topmost painter decides the colour
    feed.painters.unshift(painter);
  }
  return [...byKey.values()];
};

/** the colour the feature shows on the map, null where no layer paints it */
const paintOf = (
  painters: Painter[],
  feature: { id?: unknown; properties: Record<string, unknown> },
  zoom: number
): { colour: string; catalogId: string; layerId: string } | null => {
  const subject = { type: 3 as const, id: feature.id, properties: feature.properties };
  const globals = { zoom };
  for (const painter of painters) {
    try {
      if (!painter.filter.filter(globals, subject)) continue;
      const opacity = Number(painter.opacity.evaluate(globals, subject, {}));
      if (!(opacity > 0)) continue;
      const colour = painter.colour.evaluate(globals, subject, {}) as unknown;
      if (!(colour instanceof Color) || colour.a <= 0) continue;
      return { colour: toHex(colour.rgb), catalogId: painter.catalogId, layerId: painter.layerId };
    } catch {
      // an expression this feature cannot satisfy: next painter
    }
  }
  return null;
};

type Collected = { areas: GlassArea[]; signature: string };

/** every painted area in the loaded tiles, its tile pieces joined */
const collectAreas = (map: MaplibreMap, feeds: Feed[]): Collected => {
  const groups = new Map<
    string,
    Omit<GlassArea, "polygons"> & { pieces: Feature<Polygon | MultiPolygon>[] }
  >();
  const fills = new Map(
    (map.getStyle()?.layers ?? [])
      .filter((layer) => layer.type === "fill")
      .map((layer) => [layer.id, layer])
  );
  let coordinates = 0;
  const zoom = Math.floor(map.getZoom());
  for (const feed of feeds) {
    let features: ReturnType<MaplibreMap["querySourceFeatures"]> = [];
    try {
      features = map.querySourceFeatures(feed.source, { sourceLayer: feed.sourceLayer });
    } catch (error) {
      console.warn("[LAYER LAB glass] query failed", feed.key, error);
      continue;
    }
    for (const feature of features) {
      const geometry = feature.geometry;
      if (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") continue;
      const properties = (feature.properties ?? {}) as Record<string, unknown>;
      const paint = paintOf(feed.painters, { id: feature.id, properties }, zoom);
      if (!paint) continue;
      // tile pieces of one feature share its id, or else all its attributes
      const identity =
        feature.id !== undefined && feature.id !== null
          ? `id:${String(feature.id)}`
          : `props:${JSON.stringify(properties)}`;
      const key = `${feed.key}|${identity}|${paint.colour}`;
      let group = groups.get(key);
      if (!group) {
        const layer = fills.get(paint.layerId);
        if (!layer) continue;
        // querySourceFeatures has no style layer. Restore the original fill
        // and its metadata for the normal selection and info box path.
        group = {
          layerId: paint.catalogId,
          colour: paint.colour,
          feature: Object.assign(feature, {
            layer,
            source: feed.source,
            sourceLayer: feed.sourceLayer,
            state: {},
          }),
          pieces: [],
        };
        groups.set(key, group);
      }
      group.pieces.push({ type: "Feature", properties: {}, geometry });
      coordinates +=
        geometry.type === "Polygon"
          ? geometry.coordinates.reduce((sum, ring) => sum + ring.length, 0)
          : geometry.coordinates.reduce(
              (sum, polygon) => sum + polygon.reduce((s, ring) => s + ring.length, 0),
              0
            );
    }
  }
  const areas: GlassArea[] = [];
  let pieces = 0;
  for (const [key, group] of groups) {
    pieces += group.pieces.length;
    let geometry: Polygon | MultiPolygon | null = group.pieces[0].geometry;
    if (group.pieces.length > 1) {
      try {
        geometry = union(featureCollection(group.pieces))?.geometry ?? null;
      } catch (error) {
        console.warn("[LAYER LAB glass] union failed", key, error);
        geometry = null;
      }
    }
    if (!geometry) continue;
    group.feature.geometry = geometry;
    areas.push({
      feature: group.feature,
      layerId: group.layerId,
      colour: group.colour,
      polygons: (geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.coordinates) as LngLatPair[][][],
    });
  }
  const identities = [...groups.keys()].sort().join(",");
  return { areas, signature: `${pieces}:${coordinates}:${identities}` };
};

/**
 * Transparent fill per source + source-layer: keeps the tiles loading while
 * the catalog layers themselves are off the mesh (visibility none). The lab
 * hook keeps it in the drape, where it paints nothing.
 */
const syncFeedLayers = (map: MaplibreMap, feeds: Feed[]) => {
  const wanted = new Map(
    feeds.map((feed) => [`${FEED_PREFIX}${feed.source}::${feed.sourceLayer}`, feed])
  );
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.id.startsWith(FEED_PREFIX) && !wanted.has(layer.id)) {
      map.removeLayer(layer.id);
    }
  }
  for (const [id, feed] of wanted) {
    if (map.getLayer(id)) continue;
    map.addLayer({
      id,
      type: "fill",
      source: feed.source,
      "source-layer": feed.sourceLayer,
      paint: { "fill-opacity": 0 },
      metadata: { [LAB_FEED_METADATA_KEY]: true },
    });
  }
};

// ── geometry ─────────────────────────────────────────────────

type Buffers = {
  positions: number[];
  rises: number[];
  tops: number[];
  /** metres above the ground under the vertex (storey lines, foot glow) */
  metres: number[];
  /** metres down from the lid above the vertex (top rim glow) */
  toTops: number[];
  indices: number[];
};

const newBuffers = (): Buffers => ({
  positions: [],
  rises: [],
  tops: [],
  metres: [],
  toTops: [],
  indices: [],
});

const toGeometry = (buffers: Buffers) =>
  new THREE.BufferGeometry()
    .setAttribute("position", new THREE.Float32BufferAttribute(buffers.positions, 3))
    .setAttribute("aRise", new THREE.Float32BufferAttribute(buffers.rises, 1))
    .setAttribute("aTop", new THREE.Float32BufferAttribute(buffers.tops, 1))
    .setAttribute("aMetres", new THREE.Float32BufferAttribute(buffers.metres, 1))
    .setAttribute("aToTop", new THREE.Float32BufferAttribute(buffers.toTops, 1))
    .setIndex(buffers.indices);

/** absolute height of the lid above a point of the area's outline */
type TopAt = (p: LocalPoint) => number;

const signedArea = (ring: LocalPoint[]) => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    area += p.x * q.z - q.x * p.z;
  }
  return area / 2;
};

/** vertex and triangle writer for one set of buffers */
const writer = (buffers: Buffers, topAt: TopAt) => {
  const { positions, rises, tops, metres, toTops, indices } = buffers;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  return {
    vertex(p: LocalPoint, y: number, rise: number, isTop: number) {
      positions.push(p.x, y, p.z);
      rises.push(rise);
      tops.push(isTop);
      metres.push(y - p.g);
      toTops.push(Math.max(0, topAt(p) - y));
      return positions.length / 3 - 1;
    },
    triangle(i: number, j: number, k: number, wanted: THREE.Vector3) {
      a.fromArray(positions, i * 3);
      b.fromArray(positions, j * 3).sub(a);
      c.fromArray(positions, k * 3).sub(a);
      if (b.cross(c).dot(wanted) >= 0) indices.push(i, j, k);
      else indices.push(i, k, j);
    },
  };
};

/**
 * Open-bottomed prism over a polygon (outer ring + holes): foot at ground +
 * bottom, lid at `topAt` per outline point, every face pointing outwards
 * (front and back glass materials rely on that). No floor: under the ground it won the
 * depth test far from the camera and washed the whole area in glow colour
 * (Thorsten 17.12.).
 */
const addPrism = (
  buffers: Buffers,
  rings: LocalPoint[][],
  bottom: number,
  topAt: TopAt
) => {
  const usable = rings.filter((ring) => ring.length >= 3);
  if (!usable.length) return;
  const body = writer(buffers, topAt);

  const contour = usable[0].map((p) => new THREE.Vector2(p.x, p.z));
  const holes = usable
    .slice(1)
    .map((ring) => ring.map((p) => new THREE.Vector2(p.x, p.z)));
  let faces: number[][] = [];
  try {
    faces = THREE.ShapeUtils.triangulateShape(contour, holes);
  } catch {
    faces = [];
  }
  const flat = usable.flat();
  const up = new THREE.Vector3(0, 1, 0);
  const base = body.vertex(flat[0], topAt(flat[0]), 1, 1);
  flat.slice(1).forEach((p) => body.vertex(p, topAt(p), 1, 1));
  for (const [i, j, k] of faces) body.triangle(base + i, base + j, base + k, up);

  usable.forEach((ring, ringIndex) => {
    const ccw = signedArea(ring) > 0;
    const hole = ringIndex > 0;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      let out = ccw ? new THREE.Vector3(dz, 0, -dx) : new THREE.Vector3(-dz, 0, dx);
      if (hole) out = out.negate();
      const pb = body.vertex(p, p.g + bottom, 0, 0);
      const qb = body.vertex(q, q.g + bottom, 0, 0);
      const qt = body.vertex(q, topAt(q), 1, 0);
      const pt = body.vertex(p, topAt(p), 1, 0);
      body.triangle(pb, qb, qt, out);
      body.triangle(pb, qt, pt, out);
    }
  });
};

const openRing = (ring: LngLatPair[]): LngLatPair[] => {
  if (ring.length < 2) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  return first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring;
};

// ── materials ────────────────────────────────────────────────

const GLASS_VERTEX = /* glsl */ `
attribute float aRise;
attribute float aTop;
attribute float aMetres;
attribute float aToTop;
varying float vRise;
varying float vTop;
varying float vMetres;
varying float vToTop;
varying vec3 vView;
void main() {
  vRise = aRise;
  vTop = aTop;
  vMetres = aMetres;
  vToTop = aToTop;
  vec4 view = modelViewMatrix * vec4( position, 1.0 );
  vView = view.xyz;
  gl_Position = projectionMatrix * view;
}`;

// walls: stronger at the foot, faint at the top; glowing bands at the foot
// and the top edge, faint storey lines every 3 m, brighter at grazing angles
const GLASS_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uGlow;
uniform float uOpacity;
uniform vec2 uBlend; // weights of the original glass and the solid surface
uniform float uRoof;
uniform float uStoreys;
varying float vRise;
varying float vTop;
varying float vMetres;
varying float vToTop;
varying vec3 vView;
void main() {
  vec3 normal = normalize( cross( dFdx( vView ), dFdy( vView ) ) );
  float facing = abs( dot( normal, normalize( -vView ) ) );
  float fresnel = pow( 1.0 - facing, 2.0 );
  if ( vTop > 0.5 ) {
    // glass lid: light sheet, sky sheen at grazing angles ("Schleier")
    vec3 colour = mix( uColor, uGlow, 0.3 + 0.4 * fresnel );
    colour = mix( colour, vec3( 1.0 ), 0.25 * fresnel );
    float alpha = uRoof * ( 0.55 + 0.45 * fresnel );
    gl_FragColor = vec4( colour, uBlend.x * clamp( alpha * uOpacity, 0.0, 0.9 ) + uBlend.y );
    return;
  }
  float up = clamp( vRise, 0.0, 1.0 );
  float metres = vMetres;
  float toTop = max( vToTop, 0.0 );
  float foot = exp( -max( metres, 0.0 ) / 1.0 );
  float rim = exp( -toTop / 0.7 );
  float storeys = metres / 3.0;
  float storey = fract( storeys );
  float line = 1.0 - smoothstep( 0.0, 1.5 * fwidth( storeys ), min( storey, 1.0 - storey ) );
  line *= step( 1.0, metres ) * step( 1.0, toTop ) * uStoreys;
  float glow = clamp( 0.2 * fresnel + foot + rim + 0.5 * line, 0.0, 1.0 );
  float alpha = uOpacity * (
    mix( 0.38, 0.12, up ) + 0.3 * fresnel + 0.45 * foot + 0.55 * rim + 0.12 * line
  );
  gl_FragColor = vec4( mix( uColor, uGlow, glow ), uBlend.x * clamp( alpha, 0.0, 0.92 ) + uBlend.y );
}`;

const glassMaterial = (
  colours: { glass: string; glow: string },
  opacity: number,
  side: THREE.Side,
  depthFunc: THREE.DepthModes = THREE.LessEqualDepth
) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: srgbVec(colours.glass) },
      uGlow: { value: srgbVec(colours.glow) },
      uOpacity: { value: opacity },
      uBlend: { value: new THREE.Vector2() },
      uRoof: { value: 0 },
      uStoreys: { value: 0 },
    },
    vertexShader: GLASS_VERTEX,
    fragmentShader: GLASS_FRAGMENT,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    depthFunc,
    side,
  });

const lineMaterial = (
  css: string,
  widthPx: number,
  depthFunc: THREE.DepthModes = THREE.LessEqualDepth
) =>
  new LineMaterial({
    color: new THREE.Color(css).getHex(),
    linewidth: widthPx,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    depthFunc,
    worldUnits: false,
  });

// ── the tab's drawing ────────────────────────────────────────

/**
 * fixed: every lid `height` above the ground. follow: each area's lid at its
 * tallest object above the ground + `offset`, following the ground. flat:
 * each area's lid flat at its highest surface point + `offset`.
 */
export type GlassHeightMode = "fixed" | "follow" | "flat";

export type AreaGlassSettings = {
  /** 0 invisible, 0.25 original glass, 1 solid */
  opacity: number;
  /** fixed mode: metres above the ground */
  height: number;
  heightMode: GlassHeightMode;
  /** surface modes: metres above the highest point */
  offset: number;
  /** strength of the glass lid, 0 (none) to 1 */
  roof: number;
  /** faint storey lines every 3 m on the walls */
  storeys: boolean;
  /** the mesh inside the bodies turns grey */
  grey: boolean;
  /** grey = photo brightness times this */
  greyBrightness: number;
  /** red beam + dot at the object that decides each lid (surface modes) */
  peaks: boolean;
};

// ── grey mesh inside the bodies (engine side: shared-three-map-style-material) ──

type LabDrapeGrey = {
  glassGrey?: { value: number };
  glassGreyBrightness?: { value: number };
};
type GlassMaskHost = {
  publish: (canvas: HTMLCanvasElement, extent: [number, number, number, number]) => void;
  clear: () => void;
};
const labDrapeGrey = () =>
  (globalThis as { __carmaLabDrape?: LabDrapeGrey }).__carmaLabDrape;
const glassMaskHost = () =>
  (globalThis as { __carmaLabGlassMask?: GlassMaskHost }).__carmaLabGlassMask;

const MASK_PX = 2048;
const mercatorX = (lng: number) => (lng + 180) / 360;
const mercatorY = (lat: number) =>
  (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;

export type AreaGlassStatus = {
  /** catalog layers in the map whose areas can become glass, with the colours of their areas standing now */
  layers: Array<{ id: string; colours: string[] }>;
  /** areas standing as glass right now */
  areas: number;
  /** areas waiting for surface heights */
  waiting: number;
};

/** names an area across rebuilds, for its cached surface peak */
const areaKey = (area: GlassArea) => {
  let points = 0;
  for (const polygon of area.polygons) for (const ring of polygon) points += ring.length;
  const first = area.polygons[0]?.[0]?.[0] ?? [0, 0];
  return `${area.layerId}|${area.colour}|${area.polygons.length}|${points}|${first[0].toFixed(7)},${first[1].toFixed(7)}`;
};

export const createAreaGlass = (
  map: MaplibreMap,
  options: {
    /** true for a `carma-layer-id` that belongs to a layer from the catalog */
    isCatalogLayer: (catalogId: string) => boolean;
    onStatus?: (status: AreaGlassStatus) => void;
  }
) => {
  const { isCatalogLayer, onStatus } = options;
  let active = false;
  let settings = DEFAULT_GLASS;
  let feeds: Feed[] = [];
  // one canvas for the mask: the engine slot keeps its texture on it
  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = MASK_PX;
  maskCanvas.height = MASK_PX;
  let maskShown = false;
  let collected: Collected = { areas: [], signature: "" };
  let builtSignature = "";
  let groundSamples: Array<{ lng: number; lat: number; g: number | null }> = [];
  let heightTimer = 0;
  // lid heights from the drawn mesh (Thorsten 17.12.: "what you see")
  const surface = createMeshPeaks(map);
  // loaded mesh at the last build; new tiles rebuild the surface modes
  let builtMesh = "";
  // mesh tile set seen last, since when; when a build last took it in
  let meshSeen = "";
  let meshSeenAt = 0;
  let meshBuiltAt = 0;
  let meshTimer = 0;
  // areas left out of the last build until their surface tiles arrive
  let waiting = 0;
  // a newer build makes an older build's tile wait moot
  let buildToken = 0;

  const bodies: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  const lines: LineSegments2[] = [];
  // red beam + dot per area at the object deciding its lid
  const markers: THREE.Object3D[] = [];
  let dotTexture: THREE.CanvasTexture | null = null;

  // Fade from invisible to the original glass, then from glass to solid.
  // Only visible surfaces become solid. Hidden edges and the view through
  // buildings fade out as the glass becomes opaque.
  const syncMaterials = () => {
    const { opacity, roof, storeys } = settings;
    const reference = DEFAULT_GLASS.opacity;
    const solid = Math.max(0, (opacity - reference) / (1 - reference));
    const glass = opacity < reference ? opacity / reference : 1 - solid;
    for (const { material } of bodies) {
      const hidden = material.depthFunc === THREE.GreaterDepth;
      const { uBlend, uRoof, uStoreys } = material.uniforms;
      (uBlend.value as THREE.Vector2).set(glass, hidden ? 0 : solid);
      uRoof.value = roof;
      uStoreys.value = storeys ? 1 : 0;
      material.depthWrite = !hidden && opacity === 1;
    }
    for (const { material } of lines) {
      material.opacity =
        material.depthFunc === THREE.GreaterDepth ? 0.35 * glass : glass + solid;
    }
  };

  const resolution = new THREE.Vector2();
  const batches = new Map<THREE.Mesh, GlassPart[]>();
  let selection: PolygonSelection = [];
  let pickCamera: THREE.Camera | undefined;
  const outlines: LineSegments2[] = [];

  const clearOutlines = () => {
    for (const line of outlines) {
      root.remove(line);
      disposeTree(line);
    }
    outlines.length = 0;
  };

  const drawSelection = () => {
    clearOutlines();
    for (const parts of batches.values()) {
      for (const part of parts) {
        if (!isSelected(selection, part.feature) || !part.outline.length) continue;
        for (const stroke of selectionStrokes(POLYGON_SELECTION.glass)) {
          const material = lineMaterial(SELECTION_BLUE, stroke.width);
          material.opacity = stroke.opacity;
          const line = new LineSegments2(
            new LineSegmentsGeometry().setPositions(part.outline),
            material
          );
          line.frustumCulled = false;
          root.add(line);
          line.updateWorldMatrix(true, false);
          outlines.push(line);
        }
      }
    }
  };

  const unregisterPick = registerClickHitProvider(map, (point) => {
    if (!active || !settings.opacity || !pickCamera || !root.parent) return null;
    const lidVisible = settings.roof > 0 || settings.opacity > DEFAULT_GLASS.opacity;
    const feature = pickGlass(batches, pickCamera, point, map.getCanvas(), lidVisible);
    if (!feature || !map.getLayer(feature.layer.id) || !isSelectableHit(feature)) return null;
    // Keep selectable labels and POIs in front of the glass.
    const symbols = map.queryRenderedFeatures(point).filter(
      (hit) => hit.layer.type === "symbol" && isSelectableHit(hit)
    );
    return [...symbols, feature];
  });

  const overlay = createLabOverlay(map, "carma-lab-area-glass", (renderer, frame) => {
    if (!active || settings.opacity === 0) return;
    const camera = frame.renderCamera;
    pickCamera = camera;
    resolution.set(frame.viewport.x, frame.viewport.y);
    for (const body of bodies) {
      if (body.visible) renderer.render(body, camera);
    }
    for (const line of lines) {
      (line.material as LineMaterial).resolution.copy(resolution);
      renderer.render(line, camera);
    }
    for (const line of outlines) {
      line.material.resolution.copy(resolution);
      renderer.render(line, camera);
    }
    if (settings.peaks === true) {
      for (const marker of markers) {
        if (marker instanceof LineSegments2) {
          (marker.material as LineMaterial).resolution.copy(resolution);
        }
        renderer.render(marker, camera);
      }
    }
  });
  const { root } = overlay;

  const dot = () => {
    if (dotTexture) return dotTexture;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      context.beginPath();
      context.arc(32, 32, 27, 0, Math.PI * 2);
      context.fillStyle = "#ff1a1a";
      context.fill();
      context.lineWidth = 6;
      context.strokeStyle = "#ffffff";
      context.stroke();
    }
    dotTexture = new THREE.CanvasTexture(canvas);
    dotTexture.colorSpace = THREE.SRGBColorSpace;
    return dotTexture;
  };

  /**
   * Red beam from the ground up to the top of the object that decides the
   * lid, a red dot on its top; drawn over everything, so it shows through
   * buildings (Thorsten 17.12.: "why are the glass bodies so high").
   */
  const addPeakMarkers = (spots: PeakSpot[]) => {
    if (!spots.length) return;
    console.log(
      "[LAYER LAB peaks]",
      JSON.stringify(
        spots.map((s) => ({
          lng: +s.lng.toFixed(6),
          lat: +s.lat.toFixed(6),
          ground: +s.ground.toFixed(1),
          surface: +s.surface.toFixed(1),
          rise: +(s.surface - s.ground).toFixed(1),
        }))
      )
    );
    const beams: number[] = [];
    const tops: number[] = [];
    for (const spot of spots) {
      const p = overlay.toLocal(spot.lng, spot.lat);
      const ground = Number.isFinite(spot.ground) ? spot.ground : spot.surface - 1;
      beams.push(p.x, ground, p.z, p.x, spot.surface, p.z);
      tops.push(p.x, spot.surface, p.z);
    }
    const beam = new LineSegments2(
      new LineSegmentsGeometry().setPositions(beams),
      new LineMaterial({
        color: 0xff1a1a,
        linewidth: 4,
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false,
        worldUnits: false,
      })
    );
    const dots = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        "position",
        new THREE.Float32BufferAttribute(tops, 3)
      ),
      new THREE.PointsMaterial({
        size: 18,
        sizeAttenuation: false,
        map: dot(),
        transparent: true,
        alphaTest: 0.5,
        depthTest: false,
        depthWrite: false,
      })
    );
    for (const marker of [beam, dots]) {
      marker.frustumCulled = false;
      root.add(marker);
      markers.push(marker);
    }
  };

  const report = () => {
    const colours = new Map<string, Set<string>>();
    for (const feed of feeds) {
      for (const painter of feed.painters) {
        if (!colours.has(painter.catalogId)) colours.set(painter.catalogId, new Set());
      }
    }
    if (active) {
      for (const area of collected.areas) colours.get(area.layerId)?.add(area.colour);
    }
    onStatus?.({
      layers: [...colours].map(([id, set]) => ({ id, colours: [...set].sort() })),
      areas: active ? collected.areas.length - waiting : 0,
      waiting: active ? waiting : 0,
    });
  };

  const clear = () => {
    pickCamera = undefined;
    batches.clear();
    clearOutlines();
    for (const object of [...bodies, ...lines, ...markers]) {
      root.remove(object);
      disposeTree(object);
    }
    bodies.length = 0;
    lines.length = 0;
    markers.length = 0;
    waiting = 0;
    buildToken++;
    window.clearTimeout(meshTimer);
  };

  /** top-down mask of the standing bodies, white inside, for the grey mesh */
  const publishMask = (areas: GlassArea[]) => {
    const host = glassMaskHost();
    const context = maskCanvas.getContext("2d");
    if (!host || !context) return;
    if (!areas.length) {
      if (maskShown) host.clear();
      maskShown = false;
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const area of areas) {
      for (const polygon of area.polygons) {
        for (const ring of polygon) {
          for (const [lng, lat] of ring) {
            const x = mercatorX(lng);
            const y = mercatorY(lat);
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
    // a little room, so the outline never sits on the picture edge
    const pad = Math.max(maxX - minX, maxY - minY) * 0.02 + 1e-7;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
    const sx = MASK_PX / (maxX - minX);
    const sy = MASK_PX / (maxY - minY);
    context.clearRect(0, 0, MASK_PX, MASK_PX);
    context.fillStyle = "#ffffff";
    for (const area of areas) {
      for (const polygon of area.polygons) {
        context.beginPath();
        for (const ring of polygon) {
          ring.forEach(([lng, lat], index) => {
            const px = (mercatorX(lng) - minX) * sx;
            const py = (mercatorY(lat) - minY) * sy;
            if (index === 0) context.moveTo(px, py);
            else context.lineTo(px, py);
          });
          context.closePath();
        }
        context.fill("evenodd");
      }
    }
    host.publish(maskCanvas, [minX, minY, maxX, maxY]);
    maskShown = true;
  };

  /** grey mesh switch and sliders into the engine's uniforms */
  const syncGrey = () => {
    const drape = labDrapeGrey();
    if (!drape) return;
    if (drape.glassGrey) {
      drape.glassGrey.value =
        active && settings.opacity > 0 && settings.grey ? 1 : 0;
    }
    if (drape.glassGreyBrightness) {
      drape.glassGreyBrightness.value = Number.isFinite(settings.greyBrightness)
        ? settings.greyBrightness
        : 1;
    }
  };

  /**
   * Lid height for one area, undefined while its surface tiles load. Areas
   * without surface data keep the fixed height.
   */
  const topFor = (
    area: GlassArea
  ): { topAt: TopAt; spot: PeakSpot | null } | undefined => {
    const { heightMode, height, offset } = settings;
    const fixed: TopAt = (p) => p.g + height;
    if (heightMode === "fixed") return { topAt: fixed, spot: null };
    const peak = surface.peakOf(areaKey(area), area.polygons);
    if (peak === undefined) return undefined;
    if (peak === null) return { topAt: fixed, spot: null };
    if (heightMode === "follow") {
      const rise = Math.max(1, peak.above + offset);
      return { topAt: (p) => p.g + rise, spot: peak.aboveSpot };
    }
    const level = peak.top + offset;
    return { topAt: (p) => Math.max(p.g + 1, level), spot: peak.topSpot };
  };

  const build = () => {
    clear();
    groundSamples = [];
    builtSignature = collected.signature;
    builtMesh = settings.heightMode === "fixed" ? "" : surface.signature();
    meshBuiltAt = performance.now();
    if (!active || !collected.areas.length) {
      publishMask([]);
      map.triggerRepaint();
      return;
    }
    const ground = createGroundSampler(map);
    const center = map.getCenter();
    const fallback = ground(center.lng, center.lat) ?? 0;
    let missingGround = 0;
    let pointCount = 0;
    const allPoints: Array<{ lng: number; lat: number; g: number | null }> = [];
    const local = (lng: number, lat: number): LocalPoint => {
      const p = overlay.toLocal(lng, lat);
      const g = ground(lng, lat);
      if (g === null) missingGround++;
      if (pointCount++ % 7 === 0) allPoints.push({ lng, lat, g });
      return { x: p.x, z: p.z, g: g ?? fallback };
    };
    const densify = (ring: LngLatPair[]): LngLatPair[] => {
      const out: LngLatPair[] = [];
      for (let i = 0; i < ring.length; i++) {
        const [lng1, lat1] = ring[i];
        const [lng2, lat2] = ring[(i + 1) % ring.length];
        const dx = (lng2 - lng1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
        const dy = (lat2 - lat1) * 111320;
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / DENSIFY_M));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          out.push([lng1 + (lng2 - lng1) * t, lat1 + (lat2 - lat1) * t]);
        }
      }
      return out;
    };

    const token = buildToken;
    const bottom = -1.5;
    // one glass set (body, lid, edges) per colour the layers paint
    const groups = new Map<string, Array<{ area: GlassArea; topAt: TopAt }>>();
    const spots: PeakSpot[] = [];
    for (const area of collected.areas) {
      const top = topFor(area);
      if (!top) {
        waiting++;
        continue;
      }
      if (top.spot) spots.push(top.spot);
      const { topAt } = top;
      const fill = tintsFill(POLYGON_SELECTION.glass) && isSelected(selection, area.feature)
        ? "#" + new THREE.Color(area.colour).lerp(new THREE.Color(SELECTION_BLUE), 0.55).getHexString()
        : area.colour;
      const list = groups.get(fill);
      if (list) list.push({ area, topAt });
      else groups.set(fill, [{ area, topAt }]);
    }
    addPeakMarkers(spots);

    for (const [fill, list] of groups) {
      const colours = glassColours(fill);
      const body = newBuffers();
      const edges: number[] = [];
      const parts: GlassPart[] = [];
      for (const { area, topAt } of list) {
        const firstEdge = edges.length;
        const roof: number[] = [];
        for (const polygon of area.polygons) {
          const rings = polygon.map((ring) =>
            densify(openRing(ring)).map(([lng, lat]) => local(lng, lat))
          );
          addPrism(body, rings, bottom, topAt);
          for (const ring of rings) {
            for (let i = 0; i < ring.length; i++) {
              const p = ring[i];
              const q = ring[(i + 1) % ring.length];
              edges.push(p.x, p.g + 0.3, p.z, q.x, q.g + 0.3, q.z);
              edges.push(p.x, topAt(p), p.z, q.x, topAt(q), q.z);
              roof.push(p.x, topAt(p), p.z, q.x, topAt(q), q.z);
            }
          }
          // vertical glow at the real corners (not at densified points)
          for (const ring of polygon.map(openRing)) {
            for (let i = 0; i < ring.length; i++) {
              const prev = ring[(i - 1 + ring.length) % ring.length];
              const here = ring[i];
              const next = ring[(i + 1) % ring.length];
              const a1 = Math.atan2(here[1] - prev[1], (here[0] - prev[0]) * 0.63);
              const a2 = Math.atan2(next[1] - here[1], (next[0] - here[0]) * 0.63);
              let turn = Math.abs(a2 - a1);
              if (turn > Math.PI) turn = 2 * Math.PI - turn;
              if (turn < CORNER_TURN_RAD) continue;
              const p = local(here[0], here[1]);
              edges.push(p.x, p.g + 0.3, p.z, p.x, topAt(p), p.z);
            }
          }
        }
        parts.push({
          feature: area.feature,
          endFace: body.indices.length / 3,
          outline: POLYGON_SELECTION.roofOnly ? roof : edges.slice(firstEdge),
        });
      }

      if (body.indices.length) {
        const geometry = toGeometry(body);
        // hidden behind buildings: faint, so the body reads through them
        const xray = new THREE.Mesh(
          geometry,
          glassMaterial(colours, 0.3, THREE.DoubleSide, THREE.GreaterDepth)
        );
        batches.set(xray, parts);
        const back = new THREE.Mesh(
          geometry,
          glassMaterial(colours, 0.8, THREE.BackSide)
        );
        const front = new THREE.Mesh(
          geometry,
          glassMaterial(colours, 1, THREE.FrontSide)
        );
        for (const mesh of [xray, back, front]) {
          mesh.frustumCulled = false;
          root.add(mesh);
          bodies.push(mesh);
        }
      }
      if (edges.length) {
        const hidden = new LineSegments2(
          new LineSegmentsGeometry().setPositions(edges),
          lineMaterial(colours.glow, 1.5, THREE.GreaterDepth)
        );
        const shown = new LineSegments2(
          new LineSegmentsGeometry().setPositions(edges),
          lineMaterial(colours.glow, 2.2)
        );
        for (const line of [hidden, shown]) {
          line.frustumCulled = false;
          root.add(line);
          lines.push(line);
        }
      }
    }
    syncMaterials();
    drawSelection();
    const step = Math.max(1, Math.floor(allPoints.length / GROUND_SAMPLES));
    groundSamples = allPoints.filter((_, index) => index % step === 0);
    publishMask([...groups.values()].flat().map(({ area }) => area));
    console.log("[LAYER LAB glass] built", {
      areas: collected.areas.length,
      waiting,
      heightMode: settings.heightMode,
      signature: collected.signature.split(":", 2).join(":"),
      missingGround,
    });
    report();
    if (waiting) {
      // build again once the surface tiles are in, unless a newer build came
      void surface.settled().then(() => {
        if (token === buildToken && active) build();
      });
    }
    map.triggerRepaint();
  };

  /** MapLibre's ground under the bodies changed since the build */
  const groundMoved = () => {
    if (!groundSamples.length) return false;
    const ground = createGroundSampler(map);
    return groundSamples.some(({ lng, lat, g }) => {
      const now = ground(lng, lat);
      if (now === null) return false;
      return g === null || Math.abs(now - g) > GROUND_DRIFT_M;
    });
  };

  const refresh = () => {
    if (!active) return;
    feeds = findFeeds(map, isCatalogLayer);
    syncFeedLayers(map, feeds);
    collected = collectAreas(map, feeds);
    report();
    if (collected.signature !== builtSignature || groundMoved()) {
      build();
      return;
    }
    if (settings.heightMode === "fixed") return;
    // new mesh tiles: rebuild once the tile set rests, and not too often
    const mesh = surface.signature();
    if (mesh === builtMesh) return;
    const now = performance.now();
    if (mesh !== meshSeen) {
      meshSeen = mesh;
      meshSeenAt = now;
    }
    const wait = Math.max(meshSeenAt + MESH_SETTLE_MS, meshBuiltAt + MESH_REBUILD_GAP_MS) - now;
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
  // a catalog layer added or removed, or its fill layers changed
  const onStyleData = () => {
    if (!active) return;
    const next = findFeeds(map, isCatalogLayer);
    const key = (list: Feed[]) =>
      list
        .map((feed) => `${feed.key}:${feed.painters.map((painter) => painter.layerId).join("+")}`)
        .join(",");
    if (key(next) !== key(feeds)) {
      feeds = next;
      syncFeedLayers(map, feeds);
      report();
    }
  };
  map.on("idle", onIdle);
  map.on("styledata", onStyleData);

  const removeFeeds = () => {
    feeds = [];
    try {
      syncFeedLayers(map, []);
    } catch {
      // the style may be gone already
    }
  };

  return {
    setActive(next: boolean) {
      if (next === active) return;
      active = next;
      syncGrey();
      if (!next) {
        clear();
        publishMask([]);
        collected = { areas: [], signature: "" };
        builtSignature = "";
        removeFeeds();
        report();
        map.triggerRepaint();
        return;
      }
      refresh();
      map.triggerRepaint();
    },
    setSelection(next: PolygonSelection) {
      selection = next;
      if (tintsFill(POLYGON_SELECTION.glass)) build();
      else drawSelection();
      map.triggerRepaint();
    },
    setSettings(next: AreaGlassSettings) {
      const rebuild =
        next.height !== settings.height ||
        next.heightMode !== settings.heightMode ||
        next.offset !== settings.offset;
      settings = next;
      syncMaterials();
      syncGrey();
      if (rebuild && active) {
        // one rebuild after the slider rests
        window.clearTimeout(heightTimer);
        heightTimer = window.setTimeout(build, 150);
      }
      map.triggerRepaint();
    },
    dispose() {
      unregisterPick();
      active = false;
      window.clearTimeout(heightTimer);
      map.off("idle", onIdle);
      map.off("styledata", onStyleData);
      clear();
      publishMask([]);
      syncGrey();
      dotTexture?.dispose();
      dotTexture = null;
      surface.dispose();
      removeFeeds();
      overlay.dispose();
    },
  };
};
