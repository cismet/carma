import { MercatorCoordinate } from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";
import * as THREE from "three";

import type { SharedThreeSceneRuntime } from "../../core/shared-three-scene-types";
import {
  getMapStyleMeshLineMode,
  MESH_WALL_HEIGHT_METADATA_KEY,
  MESH_WALL_WIDTH_METADATA_KEY,
} from "./map-style-layer-suppression";
import { getSharedThreeSceneLayer } from "./shared-three-scene-registry";

/**
 * Walls for line layers marked `carma:meshLine: "wall"`.
 *
 * A line draped onto the terrain vanishes under a mesh that brings its own
 * ground, trees and roofs; one drawn over the whole scene floats across
 * everything. A wall stands on the terrain instead: a translucent band from
 * just below the ground to `carma:wallHeight` metres (default 30), solid
 * up to half its height and fading above, depth-tested, so a house or a wood in front of it hides its foot
 * and its upper part still shows above them. Seen from above or from far
 * away a wall has no width, so the shader spreads foot and top apart across
 * the line on screen until the wall covers at least `carma:wallWidth` CSS
 * pixels (default 20); from the side that only makes it a little taller.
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
const DEFAULT_WALL_WIDTH_PIXELS = 20;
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
  /** least width on screen, CSS pixels */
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
attribute float aRise;
/** the other end of this post: the top for a foot vertex, the foot for a top */
attribute vec3 aOther;
/** the same end of the neighbouring post */
attribute vec3 aNeighbor;
/** 1 when the neighbour is the next post, -1 when it is the previous one */
attribute float aNeighborSign;
/** drawing buffer size in device pixels */
uniform vec2 uViewport;
/** least wall width on screen in device pixels */
uniform float uWidth;
varying float vRise;

vec4 toClip(vec3 p) {
  return projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}

void main() {
  vRise = aRise;
  vec4 clip = toClip(position);
  vec4 other = toClip(aOther);
  vec4 neighbor = toClip(aNeighbor);
  if (uWidth > 0.0 && clip.w > 0.0 && other.w > 0.0 && neighbor.w > 0.0) {
    vec2 half_ = uViewport * 0.5;
    vec2 here = clip.xy / clip.w * half_;
    vec2 along = (neighbor.xy / neighbor.w * half_ - here) * aNeighborSign;
    if (dot(along, along) > 1e-8) {
      along = normalize(along);
      vec2 across = vec2(-along.y, along.x);
      // foot to top on screen; across points the same way, so the top moves
      // up and the foot down instead of the wall twisting
      vec2 rise = (other.xy / other.w * half_ - here) * (aRise > 0.5 ? -1.0 : 1.0);
      if (dot(across, rise) < 0.0) across = -across;
      float side = aRise > 0.5 ? 0.5 : -0.5;
      clip.xy += across * side * uWidth / half_ * clip.w;
    }
  }
  gl_Position = clip;
}`;

const WALL_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vRise;
void main() {
  // full strength up to half the height, so the band reads from far away
  // and above a wood or a roof; fades linearly to nothing at the top
  float fade = 1.0 - clamp((vRise - 0.5) * 2.0, 0.0, 1.0);
  gl_FragColor = vec4(uColor, uOpacity * fade);
}`;

const createWallMaterial = (color: string, opacity: number) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uViewport: { value: new THREE.Vector2(1, 1) },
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
        (uniforms.uViewport.value as THREE.Vector2).set(
          canvas.width,
          canvas.height
        );
        uniforms.uWidth.value = wall.spec.width * pixelRatio;
      }
      renderer.render(root, frame.renderCamera);
    },
    // the shared scene let go of the runtime (removed, or the scene disposed)
    dispose: () => {
      host = null;
    },
  };

  /** the wall's triangles in the runtime frame: x east, y up, z south */
  const buildGeometry = (wall: Wall): THREE.BufferGeometry => {
    const positions: number[] = [];
    const others: number[] = [];
    const neighbors: number[] = [];
    const neighborSigns: number[] = [];
    const rises: number[] = [];
    const indices: number[] = [];
    const toFrame = (lng: number, lat: number, altitude: number) => {
      const point = MercatorCoordinate.fromLngLat({ lng, lat }, altitude);
      return [
        (point.x - origin!.x) / meterScale,
        point.z / meterScale,
        (point.y - origin!.y) / meterScale,
      ];
    };
    wall.lines.forEach((line, lineIndex) => {
      if (line.length < 2) return;
      const heights = wall.heights[lineIndex] ?? [];
      // the fade starts at the ground, not at the buried foot
      const posts = line.map(([lng, lat], index) => {
        const ground = heights[index] ?? 0;
        return {
          foot: toFrame(lng, lat, ground - FOOT_DEPTH_METERS),
          top: toFrame(lng, lat, ground + wall.spec.height),
        };
      });
      const first = positions.length / 3;
      posts.forEach((post, index) => {
        const last = index === posts.length - 1;
        const neighbor = posts[last ? index - 1 : index + 1];
        const sign = last ? -1 : 1;
        positions.push(...post.foot, ...post.top);
        others.push(...post.top, ...post.foot);
        neighbors.push(...neighbor.foot, ...neighbor.top);
        neighborSigns.push(sign, sign);
        rises.push(0, 1);
        if (index > 0) {
          const a = first + (index - 1) * 2;
          const b = a + 2;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      });
    });
    return new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute("aOther", new THREE.Float32BufferAttribute(others, 3))
      .setAttribute("aNeighbor", new THREE.Float32BufferAttribute(neighbors, 3))
      .setAttribute(
        "aNeighborSign",
        new THREE.Float32BufferAttribute(neighborSigns, 1)
      )
      .setAttribute("aRise", new THREE.Float32BufferAttribute(rises, 1))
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
      createWallMaterial(spec.color, spec.opacity)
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
