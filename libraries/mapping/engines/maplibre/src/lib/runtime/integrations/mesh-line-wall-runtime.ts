import { MercatorCoordinate } from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";
import * as THREE from "three";

import type { SharedThreeSceneRuntime } from "../../core/shared-three-scene-types";
import {
  getMapStyleMeshLineMode,
  MESH_WALL_HEIGHT_METADATA_KEY,
  MESH_WALL_THICKNESS_METADATA_KEY,
  MESH_WALL_WIDTH_METADATA_KEY,
} from "./map-style-layer-suppression";
import { getSharedThreeSceneLayer } from "./shared-three-scene-registry";

/**
 * Walls for line layers marked `carma:meshLine: "wall"`.
 *
 * A line draped onto the terrain vanishes under a mesh that brings its own
 * ground, trees and roofs; one drawn over the whole scene floats across
 * everything. A wall stands on the terrain instead: a thick glass wall from
 * just below the ground to `carma:wallHeight` metres (default 30),
 * `carma:wallThickness` metres thick (default 5), with translucent sides
 * that fade upwards and a solid top in the line colour. It is depth-tested,
 * so a house or a wood in front of it hides its foot and its upper part
 * still shows above them. From far away a few metres shrink to a hairline,
 * so the shader widens the wall until it is at least `carma:wallWidth` CSS
 * pixels thick on screen (default 4). The widening depends on the distance
 * only, not on the angle, so a wall seen face-on does not reach out towards
 * the camera.
 *
 * The line comes from the layer's GeoJSON source (a `data` url or inline
 * GeoJSON; vector tiles would only give clipped pieces), with the colour and
 * opacity of the layer's paint. Points with a third coordinate stand at that
 * ground height; a wall whose points all carry one is built once. Without
 * heights the wall reads the terrain under every point whenever the map
 * settles, which costs about 0.17 ms per point (a 100 km boundary blocks
 * the page for a second each time), so long lines should bring heights. The walls join the map's shared three.js
 * scene as one overlay runtime while that scene draws, so only the 3D view
 * shows them; in 2D the line layer draws as a plain line.
 */

/** line edges are cut into pieces this long, so the wall follows the terrain */
const SEGMENT_METERS = 20;
/** how far the wall's foot reaches below the terrain, against small gaps */
const FOOT_DEPTH_METERS = 3;
const DEFAULT_WALL_HEIGHT_METERS = 30;
const DEFAULT_WALL_THICKNESS_METERS = 5;
const DEFAULT_WALL_WIDTH_PIXELS = 4;
/** terrain heights that moved less than this leave the walls as they are */
const HEIGHT_TOLERANCE_METERS = 0.25;

const RUNTIME_ID = "carma-mesh-line-walls";

/** [lng, lat] or [lng, lat, ground height in metres] */
type Line = number[][];

type WallSpec = {
  layerId: string;
  /** source data url, or a key for inline data */
  dataKey: string;
  data: unknown;
  color: string;
  opacity: number;
  height: number;
  /** thickness in metres */
  thickness: number;
  /** least thickness on screen, CSS pixels */
  width: number;
};

type Wall = {
  spec: WallSpec;
  /** densified lines in lon/lat */
  lines: Line[];
  /** ground height under every point, line by line */
  heights: number[][];
  /** the heights came with the data; the terrain is never queried */
  fixed: boolean;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
};

const readLines = (geojson: unknown): Line[] => {
  const node = geojson as {
    type?: string;
    coordinates?: unknown;
    geometry?: unknown;
    features?: unknown[];
    geometries?: unknown[];
  };
  switch (node?.type) {
    case "FeatureCollection":
      return (node.features ?? []).flatMap(readLines);
    case "Feature":
      return readLines(node.geometry);
    case "GeometryCollection":
      return (node.geometries ?? []).flatMap(readLines);
    case "LineString":
      return [node.coordinates as Line];
    case "MultiLineString":
    case "Polygon":
      return node.coordinates as Line[];
    case "MultiPolygon":
      return (node.coordinates as Line[][]).flat();
    default:
      return [];
  }
};

/** the line with every edge cut into pieces of at most SEGMENT_METERS */
const densify = (line: Line): Line => {
  const points: Line = [];
  for (let index = 0; index + 1 < line.length; index++) {
    const [lng1, lat1, z1] = line[index];
    const [lng2, lat2, z2] = line[index + 1];
    const withHeight = z1 !== undefined && z2 !== undefined;
    const a = MercatorCoordinate.fromLngLat({ lng: lng1, lat: lat1 });
    const b = MercatorCoordinate.fromLngLat({ lng: lng2, lat: lat2 });
    const meters =
      Math.hypot(b.x - a.x, b.y - a.y) / a.meterInMercatorCoordinateUnits();
    const steps = Math.max(1, Math.ceil(meters / SEGMENT_METERS));
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      const lng = lng1 + (lng2 - lng1) * t;
      const lat = lat1 + (lat2 - lat1) * t;
      points.push(withHeight ? [lng, lat, z1 + (z2 - z1) * t] : [lng, lat]);
    }
  }
  const last = line[line.length - 1];
  if (last) points.push([...last]);
  return points;
};

const WALL_VERTEX = /* glsl */ `
/** horizontal unit vector from the line to this side of the wall */
attribute vec3 aSide;
/** 0 at the buried foot, 1 at the top */
attribute float aRise;
/** 1 for the top surface, 0 for the sides */
attribute float aTop;
/** half the thickness in metres */
uniform float uHalfThickness;
/** drawing buffer width in device pixels */
uniform float uViewportWidth;
/** least thickness on screen in device pixels */
uniform float uWidth;
varying float vRise;
varying float vTop;

void main() {
  vRise = aRise;
  vTop = aTop;
  float halfThickness = uHalfThickness;
  vec4 center = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  if (uWidth > 0.0 && center.w > 0.0) {
    // metres per device pixel at this depth, the same in every direction,
    // so the widening follows the distance and never the viewing angle
    float metersPerPixel = 2.0 * center.w / (projectionMatrix[0][0] * uViewportWidth);
    halfThickness = max(halfThickness, 0.5 * uWidth * metersPerPixel);
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + aSide * halfThickness, 1.0);
}`;

const WALL_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
/** where the ground is on the side, as a share of foot to top */
uniform float uGround;
varying float vRise;
varying float vTop;
void main() {
  if (vTop > 0.5) {
    gl_FragColor = vec4(uColor, min(1.0, uOpacity * 1.2));
    return;
  }
  // glass sides: strongest at the ground, lighter and clearer upwards
  float up = clamp((vRise - uGround) / (1.0 - uGround), 0.0, 1.0);
  gl_FragColor = vec4(mix(uColor, vec3(1.0), up * 0.2), uOpacity * mix(0.72, 0.26, up));
}`;

const createWallMaterial = (spec: WallSpec) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(spec.color) },
      uOpacity: { value: spec.opacity },
      uGround: {
        value: FOOT_DEPTH_METERS / (FOOT_DEPTH_METERS + spec.height),
      },
      uHalfThickness: { value: spec.thickness / 2 },
      uViewportWidth: { value: 1 },
      uWidth: { value: 0 },
    },
    vertexShader: WALL_VERTEX,
    fragmentShader: WALL_FRAGMENT,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

const paintString = (value: unknown, fallback: string): string =>
  typeof value === "string" ? value : fallback;
const paintNumber = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

export type MeshLineWalls = { dispose: () => void };

export function startMeshLineWalls(map: MaplibreMap): MeshLineWalls {
  let disposed = false;
  const root = new THREE.Group();
  const walls = new Map<string, Wall>();
  /** GeoJSON by url, shared by the walls and kept for the page */
  const fetched = new Map<string, Promise<unknown>>();
  /** the wall frame's origin, the first wall's first point */
  let origin: MercatorCoordinate | null = null;
  let originLngLat: [number, number] = [0, 0];
  let meterScale = 1;
  let host: ReturnType<typeof getSharedThreeSceneLayer> = null;

  const runtime: SharedThreeSceneRuntime = {
    id: RUNTIME_ID,
    originLngLat,
    root,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    renderAsOverlay: true,
    // after every surface, like the annotations
    updatePriority: 1000,
    update: () => {
      root.visible = walls.size > 0;
    },
    renderOverlay: (renderer, frame) => {
      if (!root.visible) return;
      const canvas = map.getCanvas();
      const pixelRatio = map.getPixelRatio();
      for (const wall of walls.values()) {
        const uniforms = wall.mesh.material.uniforms;
        uniforms.uViewportWidth.value = canvas.width;
        uniforms.uWidth.value = wall.spec.width * pixelRatio;
      }
      renderer.render(root, frame.renderCamera);
    },
    // the shared scene let go of the runtime (removed, or the scene disposed)
    dispose: () => {
      host = null;
    },
  };

  /**
   * The wall's triangles in the runtime frame (x east, y up, z south): per
   * post a foot and a top on the line, pushed to either side by the shader
   * along `aSide`. Each pair of posts gives two sides and the top surface;
   * a line that is not closed also gets a cap at both ends.
   */
  const buildGeometry = (wall: Wall): THREE.BufferGeometry => {
    const positions: number[] = [];
    const sides: number[] = [];
    const rises: number[] = [];
    const tops: number[] = [];
    const indices: number[] = [];
    const toFrame = (lng: number, lat: number, altitude: number) => {
      const point = MercatorCoordinate.fromLngLat({ lng, lat }, altitude);
      return [
        (point.x - origin!.x) / meterScale,
        point.z / meterScale,
        (point.y - origin!.y) / meterScale,
      ];
    };
    const vertex = (
      position: number[],
      side: number[],
      rise: number,
      top: number
    ) => {
      positions.push(...position);
      sides.push(...side);
      rises.push(rise);
      tops.push(top);
      return positions.length / 3 - 1;
    };
    wall.lines.forEach((line, lineIndex) => {
      if (line.length < 2) return;
      const heights = wall.heights[lineIndex] ?? [];
      const posts = line.map(([lng, lat], index) => {
        const ground = heights[index] ?? 0;
        return {
          foot: toFrame(lng, lat, ground - FOOT_DEPTH_METERS),
          top: toFrame(lng, lat, ground + wall.spec.height),
        };
      });
      const [firstLng, firstLat] = line[0];
      const [lastLng, lastLat] = line[line.length - 1];
      const closed = firstLng === lastLng && firstLat === lastLat;
      // per post: left foot, left top, right foot, right top, left and
      // right top again for the top surface (own vertices, own shading)
      const rings = posts.map((post, index) => {
        let previous = posts[Math.max(0, index - 1)];
        let next = posts[Math.min(posts.length - 1, index + 1)];
        if (closed && index === 0) previous = posts[posts.length - 2];
        if (closed && index === posts.length - 1) next = posts[1];
        const dx = next.foot[0] - previous.foot[0];
        const dz = next.foot[2] - previous.foot[2];
        const length = Math.hypot(dx, dz) || 1;
        const left = [-dz / length, 0, dx / length];
        const right = [dz / length, 0, -dx / length];
        return [
          vertex(post.foot, left, 0, 0),
          vertex(post.top, left, 1, 0),
          vertex(post.foot, right, 0, 0),
          vertex(post.top, right, 1, 0),
          vertex(post.top, left, 1, 1),
          vertex(post.top, right, 1, 1),
        ];
      });
      const quad = (a: number, b: number, c: number, d: number) =>
        indices.push(a, b, c, c, b, d);
      for (let index = 1; index < rings.length; index++) {
        const p = rings[index - 1];
        const q = rings[index];
        quad(p[0], q[0], p[1], q[1]); // left side
        quad(p[2], q[2], p[3], q[3]); // right side
        quad(p[4], q[4], p[5], q[5]); // top
      }
      if (!closed) {
        for (const ring of [rings[0], rings[rings.length - 1]]) {
          quad(ring[0], ring[2], ring[1], ring[3]);
        }
      }
    });
    return new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute("aSide", new THREE.Float32BufferAttribute(sides, 3))
      .setAttribute("aRise", new THREE.Float32BufferAttribute(rises, 1))
      .setAttribute("aTop", new THREE.Float32BufferAttribute(tops, 1))
      .setIndex(indices);
  };

  /**
   * Reads the terrain under every point and rebuilds the walls whose heights
   * moved. Terrain arrives in tiles; where none is loaded yet the wall stands
   * at zero, below the ground, until a later call finds it.
   */
  const updateHeights = (): boolean => {
    if (!origin) return false;
    let changed = false;
    for (const wall of walls.values()) {
      if (wall.fixed) continue;
      const next = wall.lines.map((line) =>
        line.map(([lng, lat]) => map.queryTerrainElevation([lng, lat]) ?? 0)
      );
      const same =
        next.length === wall.heights.length &&
        next.every(
          (line, lineIndex) =>
            line.length === wall.heights[lineIndex]?.length &&
            line.every(
              (height, index) =>
                Math.abs(height - wall.heights[lineIndex][index]) <=
                HEIGHT_TOLERANCE_METERS
            )
        );
      if (same) continue;
      wall.heights = next;
      const previous = wall.mesh.geometry;
      wall.mesh.geometry = buildGeometry(wall);
      previous.dispose();
      changed = true;
    }
    return changed;
  };

  const removeWall = (layerId: string) => {
    const wall = walls.get(layerId);
    if (!wall) return;
    root.remove(wall.mesh);
    wall.mesh.geometry.dispose();
    wall.mesh.material.dispose();
    walls.delete(layerId);
  };

  const addWall = (spec: WallSpec, geojson: unknown) => {
    const lines = readLines(geojson)
      .filter((line) => line.length >= 2)
      .map(densify);
    if (lines.length === 0) return;
    if (!origin) {
      originLngLat = [lines[0][0][0], lines[0][0][1]];
      origin = MercatorCoordinate.fromLngLat(
        { lng: originLngLat[0], lat: originLngLat[1] },
        0
      );
      meterScale = origin.meterInMercatorCoordinateUnits();
      runtime.originLngLat = originLngLat;
    }
    const mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      createWallMaterial(spec)
    );
    mesh.frustumCulled = false;
    const fixed = lines.every((line) =>
      line.every((point) => typeof point[2] === "number")
    );
    const wall: Wall = {
      spec,
      lines,
      heights: fixed ? lines.map((line) => line.map((point) => point[2])) : [],
      fixed,
      mesh,
    };
    wall.mesh.geometry = buildGeometry(wall);
    walls.set(spec.layerId, wall);
    root.add(mesh);
    updateHeights();
    map.triggerRepaint();
  };

  const loadData = (spec: WallSpec): Promise<unknown> => {
    if (typeof spec.data !== "string") return Promise.resolve(spec.data);
    let pending = fetched.get(spec.data);
    if (!pending) {
      pending = fetch(spec.data).then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      });
      pending.catch(() => fetched.delete(spec.data as string));
      fetched.set(spec.data, pending);
    }
    return pending;
  };

  /** the wall layers the style asks for right now */
  const readSpecs = (): WallSpec[] => {
    let order: string[];
    try {
      order = map.getLayersOrder();
    } catch {
      return []; // the style is still loading
    }
    const specs: WallSpec[] = [];
    for (const id of order) {
      const layer = map.getLayer(id);
      if (!layer || layer.type !== "line") continue;
      const metadata = layer.metadata as Record<string, unknown> | undefined;
      if (
        getMapStyleMeshLineMode({ id, type: layer.type, metadata }) !== "wall"
      )
        continue;
      if (layer.visibility === "none") continue;
      const source = map.getSource(layer.source);
      const serialized = source?.serialize?.() as
        | { type?: string; data?: unknown }
        | undefined;
      if (serialized?.type !== "geojson" || !serialized.data) {
        console.warn("[mesh-line-wall] a wall needs a GeoJSON source", {
          layer: id,
        });
        continue;
      }
      const data = serialized.data;
      specs.push({
        layerId: id,
        dataKey:
          typeof data === "string"
            ? data
            : `${layer.source}:${JSON.stringify(data).length}`,
        data,
        color: paintString(map.getPaintProperty(id, "line-color"), "#3333ff"),
        opacity: paintNumber(map.getPaintProperty(id, "line-opacity"), 0.6),
        height: paintNumber(
          metadata?.[MESH_WALL_HEIGHT_METADATA_KEY],
          DEFAULT_WALL_HEIGHT_METERS
        ),
        thickness: paintNumber(
          metadata?.[MESH_WALL_THICKNESS_METADATA_KEY],
          DEFAULT_WALL_THICKNESS_METERS
        ),
        width: paintNumber(
          metadata?.[MESH_WALL_WIDTH_METADATA_KEY],
          DEFAULT_WALL_WIDTH_PIXELS
        ),
      });
    }
    return specs;
  };

  const sameSpec = (a: WallSpec, b: WallSpec) =>
    a.dataKey === b.dataKey &&
    a.color === b.color &&
    a.opacity === b.opacity &&
    a.height === b.height &&
    a.thickness === b.thickness &&
    a.width === b.width;

  const sync = () => {
    if (disposed) return;
    const specs = readSpecs();
    const wanted = new Set(specs.map((spec) => spec.layerId));
    for (const layerId of [...walls.keys()])
      if (!wanted.has(layerId)) removeWall(layerId);
    for (const spec of specs) {
      const existing = walls.get(spec.layerId);
      if (existing && sameSpec(existing.spec, spec)) continue;
      void loadData(spec)
        .then((geojson) => {
          if (disposed) return;
          // the style may have moved on while the data loaded
          const current = readSpecs().find(
            (candidate) => candidate.layerId === spec.layerId
          );
          if (!current || !sameSpec(current, spec)) return;
          removeWall(spec.layerId);
          addWall(spec, geojson);
        })
        .catch((error: unknown) => {
          console.warn("[mesh-line-wall] line not loaded", {
            layer: spec.layerId,
            error,
          });
        });
    }
    if (walls.size === 0) map.triggerRepaint();
  };

  /** mounts the runtime while the shared scene draws, takes it out otherwise */
  const syncHost = () => {
    if (disposed) return;
    const shared = getSharedThreeSceneLayer(map);
    const drawing =
      !!shared && !shared.isRenderingPaused() && walls.size > 0 && !!origin;
    if (!drawing) {
      if (host?.hasRuntime(RUNTIME_ID)) host.removeRuntime(RUNTIME_ID);
      host = null;
      return;
    }
    if (host === shared && shared.hasRuntime(RUNTIME_ID)) return;
    if (host?.hasRuntime(RUNTIME_ID)) host.removeRuntime(RUNTIME_ID);
    shared.addRuntime(runtime);
    host = shared;
  };

  const onIdle = () => {
    if (updateHeights()) map.triggerRepaint();
  };

  map.on("styledata", sync);
  map.on("render", syncHost);
  map.on("idle", onIdle);
  map.on("terrain", onIdle);
  sync();

  return {
    dispose: () => {
      disposed = true;
      map.off("styledata", sync);
      map.off("render", syncHost);
      map.off("idle", onIdle);
      map.off("terrain", onIdle);
      if (host?.hasRuntime(RUNTIME_ID)) host.removeRuntime(RUNTIME_ID);
      host = null;
      for (const layerId of [...walls.keys()]) removeWall(layerId);
    },
  };
}
