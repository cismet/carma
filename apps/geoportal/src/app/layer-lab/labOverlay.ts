/**
 * LAYER LAB (throwaway): one overlay runtime in the shared three scene for
 * the glass tab (B-Plan glass bodies). Drawn after
 * the mesh with the mesh's depth intact, in local metres around a fixed
 * origin: x east, y up (metres above sea level), z south.
 */
import * as THREE from "three";
import { MercatorCoordinate } from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";
import {
  getSharedThreeSceneLayer,
  type SharedThreeSceneFrame,
  type SharedThreeSceneRuntime,
} from "@carma-mapping/engines/maplibre";

export type LabOverlay = {
  root: THREE.Group;
  /** local metres of a lng/lat (y left 0) */
  toLocal: (lng: number, lat: number) => { x: number; z: number };
  /** mercator coordinate of a local point */
  toMercator: (x: number, z: number) => { mx: number; my: number };
  /** MapLibre ground height, cached per ~1 m; `fallback` where no DEM is loaded */
  groundAt: (lng: number, lat: number) => number | null;
  clearGroundCache: () => void;
  /** metres per mercator unit at the origin */
  meterScale: number;
  /** where `root` sits: a second runtime with this origin shares its local metres */
  originLngLat: [number, number];
  dispose: () => void;
};

export const createLabOverlay = (
  map: MaplibreMap,
  id: string,
  draw: (renderer: THREE.WebGLRenderer, frame: SharedThreeSceneFrame) => void,
  update?: (frame: SharedThreeSceneFrame) => void
): LabOverlay => {
  const center = map.getCenter();
  const originLngLat: [number, number] = [center.lng, center.lat];
  const origin = MercatorCoordinate.fromLngLat(
    { lng: originLngLat[0], lat: originLngLat[1] },
    0
  );
  const meterScale = origin.meterInMercatorCoordinateUnits();
  const root = new THREE.Group();
  root.name = id;
  let disposed = false;
  let host: ReturnType<typeof getSharedThreeSceneLayer> = null;

  const toLocal = (lng: number, lat: number) => {
    const point = MercatorCoordinate.fromLngLat({ lng, lat }, 0);
    return {
      x: (point.x - origin.x) / meterScale,
      z: (point.y - origin.y) / meterScale,
    };
  };
  const toMercator = (x: number, z: number) => ({
    mx: origin.x + x * meterScale,
    my: origin.y + z * meterScale,
  });

  const groundCache = new Map<string, number>();
  const groundAt = (lng: number, lat: number): number | null => {
    const key = `${lng.toFixed(5)},${lat.toFixed(5)}`;
    const cached = groundCache.get(key);
    if (cached !== undefined) return cached;
    const value = map.queryTerrainElevation([lng, lat]);
    if (typeof value === "number" && Number.isFinite(value)) {
      groundCache.set(key, value);
      return value;
    }
    return null;
  };

  const runtime: SharedThreeSceneRuntime = {
    id,
    originLngLat,
    root,
    providesTerrain: false,
    receivesMapStyleTexture: false,
    renderAsOverlay: true,
    updatePriority: 1002,
    update: (frame) => update?.(frame),
    renderOverlay: (renderer, frame) => {
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        draw(renderer as THREE.WebGLRenderer, frame);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose: () => {
      host = null;
    },
  };

  const syncHost = () => {
    if (disposed) return;
    const shared = getSharedThreeSceneLayer(map);
    if (!shared || shared.isRenderingPaused()) {
      if (host?.hasRuntime(id)) host.removeRuntime(id);
      host = null;
      return;
    }
    if (host === shared && shared.hasRuntime(id)) return;
    if (host?.hasRuntime(id)) host.removeRuntime(id);
    shared.addRuntime(runtime);
    host = shared;
  };
  map.on("render", syncHost);
  syncHost();
  map.triggerRepaint();

  return {
    root,
    toLocal,
    toMercator,
    groundAt,
    clearGroundCache: () => groundCache.clear(),
    meterScale,
    originLngLat,
    dispose: () => {
      disposed = true;
      map.off("render", syncHost);
      if (host?.hasRuntime(id)) host.removeRuntime(id);
      host = null;
      map.triggerRepaint();
    },
  };
};

/** every mesh and line below `object`: geometry and material disposed */
export const disposeTree = (object: THREE.Object3D) => {
  object.traverse((child) => {
    const node = child as THREE.Mesh;
    node.geometry?.dispose?.();
    const material = node.material as THREE.Material | THREE.Material[];
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose?.();
  });
};

/** css colour as raw sRGB components for ShaderMaterials */
export const srgbVec = (css: string): THREE.Vector3 => {
  const rgb = { r: 0, g: 0, b: 0 };
  new THREE.Color(css).getRGB(rgb, THREE.SRGBColorSpace);
  return new THREE.Vector3(rgb.r, rgb.g, rgb.b);
};
