import type { Map as MaplibreMap } from "maplibre-gl";
import * as THREE from "three";

import {
  acquireSharedThreeScene,
  getMapPlaneHeight,
  registerSharedThreeSceneRuntime,
  type SharedThreeSceneRuntime,
} from "@carma-mapping/engines/maplibre";

/**
 * A staff gauge ("Pegellatte") standing on the ground at a queried spot, so
 * the water depth there can be read off against the flood. The look follows
 * the Cesium flooding map (Dec 2024): a square post 30 cm wide, chequered
 * orange and black in 10 cm steps, and a thin white beam above it that marks
 * the spot from afar and fades out close by.
 *
 * It lives in the map's shared three.js scene, so the water layer, the mesh
 * and the LoD2 buildings occlude it and are occluded by it like any other
 * object there. The beam is the exception: the water is drawn as an overlay
 * after the scene, and a translucent beam leaves no depth for it to stop at,
 * so the beam is an overlay of its own, drawn after the water.
 */

export type StaffGaugePlacement = {
  lngLat: [number, number];
  /** ground height in metres, in the frame of the map's terrain (NHN for Wuppertal) */
  groundHeight: number;
  /** metres; rounded up to whole decimetres. Default: 2 */
  height?: number;
};

export type StaffGaugeHandle = {
  setPlacement: (placement: StaffGaugePlacement) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
};

const GAUGE_WIDTH = 0.3;
const DEFAULT_GAUGE_HEIGHT = 2;
/** one chequer row */
const STEP = 0.1;
const ORANGE = "#ffa500";
const BLACK = "#000000";

/** the beam: how high it reaches, how far away it starts to show, how wide it gets */
const BEAM_HEIGHT = 5000;
const BEAM_MIN_DISTANCE = 90;
const BEAM_MAX_WIDTH_PX = 8;
const BEAM_OPACITY = 0.5;

/** the top as Cesium drew it: the same chequer, 2 by 20 cells on one face */
const TOP_ROWS = 20;

/** the sides a little darker each, so the post reads as a solid in unlit colours */
const SIDE_SHADES = { east: 0.9, west: 0.65, north: 0.75, south: 1 } as const;

/** one face of the post: two columns, one row per decimetre */
const createChequerTexture = (rows: number): THREE.CanvasTexture => {
  const cell = 16;
  const canvas = document.createElement("canvas");
  canvas.width = 2 * cell;
  canvas.height = rows * cell;
  const context = canvas.getContext("2d");
  if (context) {
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        context.fillStyle = (row + col) % 2 === 0 ? ORANGE : BLACK;
        context.fillRect(col * cell, row * cell, cell, cell);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/** metres of the ground at a latitude per degree of longitude and latitude */
const metersPerDegree = (latitude: number) => ({
  lng: 111_320 * Math.cos((latitude * Math.PI) / 180),
  lat: 110_574,
});

/** a step small enough to keep the local frame straight, large enough for float precision */
const FRAME_STEP_DEGREES = 1e-4;

export const mountStaffGauge = (
  map: MaplibreMap,
  initial: StaffGaugePlacement,
  id = "carma-staff-gauge"
): StaffGaugeHandle => {
  const lease = acquireSharedThreeScene(map);
  let placement = initial;
  let visible = true;
  let disposed = false;

  const root = new THREE.Group();
  root.name = id;
  root.matrixAutoUpdate = false;

  // the post: a unit box scaled to its size, its foot at the origin
  const postGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  let texture: THREE.CanvasTexture | null = null;
  const topTexture = createChequerTexture(TOP_ROWS);
  const sideMaterial = (shade: number) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(shade, shade, shade) });
  // BoxGeometry groups: +x east, -x west, +y top, -y bottom, +z south, -z north
  const postMaterials = [
    sideMaterial(SIDE_SHADES.east),
    sideMaterial(SIDE_SHADES.west),
    new THREE.MeshBasicMaterial({ map: topTexture }),
    new THREE.MeshBasicMaterial({ color: BLACK }),
    sideMaterial(SIDE_SHADES.south),
    sideMaterial(SIDE_SHADES.north),
  ];
  const post = new THREE.Mesh(postGeometry, postMaterials);
  post.frustumCulled = false;
  root.add(post);

  const beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(
    0,
    0.5,
    0
  );
  const beamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: BEAM_OPACITY,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeometry, beamMaterial);
  beam.frustumCulled = false;
  /** the beam's own root, placed with the post's frame */
  const beamRoot = new THREE.Group();
  beamRoot.name = `${id}-beam`;
  beamRoot.matrixAutoUpdate = false;
  beamRoot.add(beam);

  /** the post's size and the texture rows follow the height */
  const applyHeight = (): void => {
    const rows = Math.max(
      1,
      Math.ceil((placement.height ?? DEFAULT_GAUGE_HEIGHT) / STEP - 1e-6)
    );
    const height = rows * STEP;
    post.scale.set(GAUGE_WIDTH, height, GAUGE_WIDTH);
    beam.position.y = height;
    texture?.dispose();
    texture = createChequerTexture(rows);
    for (const index of [0, 1, 4, 5]) {
      const material = postMaterials[index];
      material.map = texture;
      material.needsUpdate = true;
    }
  };
  applyHeight();

  const ground = new THREE.Vector3();
  const up = new THREE.Vector3();
  const east = new THREE.Vector3();
  const south = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();

  const runtime: SharedThreeSceneRuntime = {
    id,
    originLngLat: placement.lngLat,
    root,
    update: (frame) => {
      root.visible = visible;
      beamRoot.visible = false;
      if (!visible) return;
      const { lngLat } = placement;
      // on a standalone mesh the map plane is its ground, not sea level
      const groundHeight = placement.groundHeight - getMapPlaneHeight(map);
      const project = lease.layer.projectLngLatToScene;
      if (!project(lngLat, groundHeight, ground)) {
        root.visible = false;
        return;
      }
      // a local east/up/south frame in scene units per metre, whatever the
      // scene's own axes are
      const perDegree = metersPerDegree(lngLat[1]);
      if (
        !project(lngLat, groundHeight + 1, up) ||
        !project([lngLat[0] + FRAME_STEP_DEGREES, lngLat[1]], groundHeight, east) ||
        !project([lngLat[0], lngLat[1] - FRAME_STEP_DEGREES], groundHeight, south)
      ) {
        root.visible = false;
        return;
      }
      up.sub(ground);
      east.sub(ground).multiplyScalar(1 / (FRAME_STEP_DEGREES * perDegree.lng));
      south.sub(ground).multiplyScalar(1 / (FRAME_STEP_DEGREES * perDegree.lat));
      root.matrix.makeBasis(east, up, south).setPosition(ground);
      root.matrixWorldNeedsUpdate = true;
      beamRoot.matrix.copy(root.matrix);
      beamRoot.matrixWorldNeedsUpdate = true;

      // the beam: hidden close by, a few pixels wide further away
      const unitsPerMeter = up.length();
      const camera = frame.lodCamera;
      cameraPosition.setFromMatrixPosition(camera.matrixWorld);
      const distance = cameraPosition.distanceTo(ground) / unitsPerMeter;
      const viewportHeight = frame.cssViewport?.y ?? frame.viewport.y;
      if (distance <= BEAM_MIN_DISTANCE || viewportHeight <= 0) {
        beam.visible = false;
        return;
      }
      const widthPx = Math.min(
        BEAM_MAX_WIDTH_PX,
        Math.sqrt(distance - BEAM_MIN_DISTANCE + 1) / 5
      );
      const metersPerPixel =
        (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / viewportHeight;
      // the root is scaled in metres, the post height is already in the beam's offset
      const radius = Math.max(0.05, (widthPx * metersPerPixel) / 2);
      beam.scale.set(radius, BEAM_HEIGHT, radius);
      beam.visible = true;
      beamRoot.visible = true;
    },
    dispose: () => {
      postGeometry.dispose();
      beamGeometry.dispose();
      for (const material of postMaterials) material.dispose();
      beamMaterial.dispose();
      texture?.dispose();
      topTexture.dispose();
      root.clear();
      beamRoot.clear();
    },
  };

  /**
   * The beam, drawn in the overlay pass after the water (overlays go in
   * update order, and the lower priority puts it behind the water's default).
   * The post's update places it; the resources go with the post's runtime.
   */
  const beamRuntime: SharedThreeSceneRuntime = {
    id: `${id}-beam`,
    originLngLat: placement.lngLat,
    root: beamRoot,
    renderAsOverlay: true,
    updatePriority: -1,
    update: () => undefined,
    dispose: () => undefined,
  };

  lease.layer.addRuntime(runtime);
  lease.layer.addRuntime(beamRuntime);
  const unregister = registerSharedThreeSceneRuntime(map, runtime);
  const unregisterBeam = registerSharedThreeSceneRuntime(map, beamRuntime);
  map.triggerRepaint();

  return {
    setPlacement: (next) => {
      if (disposed) return;
      const heightChanged =
        (next.height ?? DEFAULT_GAUGE_HEIGHT) !==
        (placement.height ?? DEFAULT_GAUGE_HEIGHT);
      placement = next;
      runtime.originLngLat = next.lngLat;
      beamRuntime.originLngLat = next.lngLat;
      if (heightChanged) applyHeight();
      map.triggerRepaint();
    },
    setVisible: (next) => {
      if (disposed) return;
      visible = next;
      map.triggerRepaint();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      unregister();
      unregisterBeam();
      if (lease.layer.hasRuntime(beamRuntime.id)) {
        lease.layer.removeRuntime(beamRuntime.id);
      }
      if (lease.layer.hasRuntime(id)) {
        lease.layer.removeRuntime(id);
      }
      lease.release();
      map.triggerRepaint();
    },
  };
};
