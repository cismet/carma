import { createSharedSceneLocalFrame } from "./shared-three-scene-local-frame";
import { createSharedSceneZoomPrefetch } from "./shared-three-scene-zoom-prefetch";
import { synthesizeLodCamera } from "@carma-mapping/engines/threejs";
import { MAPLIBRE_EARTH_RADIUS } from "@carma-geo/proj";
import { degToRadNumeric, PI_OVER_TWO } from "@carma-units";
import {
  snapshotTileCameraViews,
  type TileCameraView,
} from "../../core/tile-camera-demand";
import { MercatorCoordinate } from "maplibre-gl";
import type { Map as MaplibreMap, CustomRenderMethodInput } from "maplibre-gl";
import * as THREE from "three";
import type {
  SharedThreeSceneLayer,
  SharedThreeSceneLayerOptions,
  SharedThreeSceneRuntime,
  SharedThreeSceneFrame,
} from "../../core/shared-three-scene-types";
import { createSharedThreeSceneAccumulation } from "./shared-three-scene-accumulation";
import { createSharedThreeMapStyleProjection } from "./shared-three-map-style-projection";
import { createMeshGroundUnderlay } from "./mesh-ground-underlay";
import {
  gazetteerAreaRevision,
  updateLabFootprintMatrix,
} from "./shared-three-map-style-material";
import {
  configureSharedRenderCamera,
  syncSharedCanvasViewport,
  installRenderTargetDepthRangeBridge,
  clearMapStyleGroundBeforeThreeTerrain,
  clearDepthForMapStyleOverlays,
  mapLibreSkyHorizonRow,
  type DepthRange,
  type RenderTargetDepthRangeBridge,
} from "./shared-three-scene-render-context";
import { runMapLibreIdleRender } from "./maplibre-idle-render";
import { readMapLibreLayerDepthRange } from "./maplibre-depth-range";
import { setSharedThreeShadedPresentation } from "./shared-three-scene-content-registry";
import { MAP_LOADING_PHASE } from "../../core/map-loading-progress";
import { publishMapLoadingProgress } from "./map-loading-progress";
import { MAPLIBRE_EVENT } from "../../../constants/mapEvents";

/** `renderer.resetState()` leaves this clear colour behind (three's WebGLState.reset). */
const THREE_RESET_CLEAR_COLOR = [0, 0, 0, 0] as const;

/** Where MapLibre's sky begins; undefined without a sky, which keeps nothing. */
const readSkyHorizonRow = (map: MaplibreMap): number | undefined => {
  if (!map.getSky?.()) return undefined;
  return mapLibreSkyHorizonRow(
    {
      pitch: map.getPitch(),
      roll: map.getRoll(),
      height: map.transform.height,
      cameraToCenterDistance: map.transform.cameraToCenterDistance,
    },
    map.getPixelRatio()
  );
};

const rotationX = new THREE.Matrix4().makeRotationAxis(
  new THREE.Vector3(1, 0, 0),
  PI_OVER_TWO
);

/**
 * One MapLibre custom layer and one Three.js scene for all streamed point and
 * mesh content. Opaque meshes and transparent splats therefore share Three's
 * render ordering and MapLibre's existing depth buffer in a single draw.
 */
export const buildSharedThreeSceneLayer = (
  layerId: string,
  options: SharedThreeSceneLayerOptions = {}
): SharedThreeSceneLayer => {
  const scene = new THREE.Scene();
  scene.add(
    new THREE.AmbientLight(0xffffff, options.ambientLightIntensity ?? 2.4)
  );
  // Frame-mounted content is expressed in the local frame's reference fit and
  // carried to the current fit by this group alone; a refit is one matrix.
  const localFrameGroup = new THREE.Group();
  localFrameGroup.name = "shared-three-scene-local-frame";
  localFrameGroup.matrixAutoUpdate = false;
  scene.add(localFrameGroup);
  const runtimeHost = (runtime: SharedThreeSceneRuntime) =>
    runtime.mountsOnLocalFrame ? localFrameGroup : scene;
  const renderCamera = new THREE.PerspectiveCamera();
  const lodCamera = new THREE.PerspectiveCamera();
  const accumulationRuntime = createSharedThreeSceneAccumulation(layerId);
  const viewport = new THREE.Vector2(1, 1);
  const cssViewport = new THREE.Vector2(1, 1);
  const lookTarget = new THREE.Vector3();
  const runtimes = new Map<string, SharedThreeSceneRuntime>();
  // Attached and updating, but not drawn yet; see setRuntimePresentationHeld.
  const heldRuntimeIds = new Set<string>();
  const mapStyleProjection = createSharedThreeMapStyleProjection(
    layerId,
    runtimes,
    viewport
  );
  let runtimeUpdateOrder: SharedThreeSceneRuntime[] = [];
  let map: MaplibreMap | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let depthRangeBridge: RenderTargetDepthRangeBridge | null = null;
  let originMerc: MercatorCoordinate | null = null;
  let meterScale = 0;
  let renderedFrames = 0;
  let disposed = false;
  let originLngLat: readonly [number, number] | null = null;

  const localFrameState = createSharedSceneLocalFrame(localFrameGroup);

  let renderingPaused = false;
  const meshGround = createMeshGroundUnderlay(() => renderingPaused);
  const screenRenderPasses = new Set<() => void>();
  const renderScreenPasses = () => {
    if (!renderer || disposed || renderingPaused) return;
    for (const render of screenRenderPasses) render();
  };
  // Direct/point-sun frames and the final HDR accumulation use the same
  // display transform. Ordinary unshaded tiles retain their original look,
  // and so does the plain view while a runtime is held: its baked colours
  // stay on screen until the shadow view replaces them in one frame.
  const syncToneMapping = () => {
    if (!renderer) return;
    renderer.toneMapping =
      accumulationRuntime.controller && heldRuntimeIds.size === 0
        ? THREE.AgXToneMapping
        : THREE.NoToneMapping;
  };
  const tileCameraViews = new Map<string, TileCameraView>();
  const zoomPrefetch = createSharedSceneZoomPrefetch(
    layerId,
    () => runtimeUpdateOrder
  );

  const placeRuntime = (runtime: SharedThreeSceneRuntime) => {
    if (!originMerc || meterScale <= 0) return;
    const runtimeOrigin = MercatorCoordinate.fromLngLat(
      runtime.originLngLat,
      0
    );
    const runtimeScale = runtimeOrigin.meterInMercatorCoordinateUnits();
    runtime.root.position.set(
      (runtimeOrigin.x - originMerc.x) / meterScale,
      (runtimeOrigin.z - originMerc.z) / meterScale,
      (runtimeOrigin.y - originMerc.y) / meterScale
    );
    runtime.root.scale.setScalar(runtimeScale / meterScale);
    runtime.root.updateMatrixWorld(true);
  };

  const layer: SharedThreeSceneLayer = {
    id: layerId,
    type: "custom",
    renderingMode: "3d",
    setRenderingPaused(paused) {
      renderingPaused = paused;
      if (!paused) map?.triggerRepaint();
    },
    isRenderingPaused: () => renderingPaused,
    getMeshGroundCaptureLayer: () => meshGround.captureLayer,

    setTileCameraView(view) {
      if (disposed) return;
      snapshotTileCameraViews([view]);
      tileCameraViews.set(view.id, view);
      map?.triggerRepaint();
    },

    removeTileCameraView(id) {
      if (tileCameraViews.delete(id)) map?.triggerRepaint();
    },

    requestTileCameraAhead(viewAt, aheadMs, validForMs = 250) {
      if (
        !Number.isFinite(aheadMs) ||
        aheadMs < 0 ||
        aheadMs > 5000 ||
        !Number.isFinite(validForMs) ||
        validForMs <= 0 ||
        validForMs > 2000
      )
        throw new Error(
          "Prediction needs aheadMs in [0, 5000] and validity in (0, 2000] ms"
        );
      const [view] = snapshotTileCameraViews([viewAt(aheadMs)]);
      if (!disposed) {
        for (const runtime of runtimeUpdateOrder)
          runtime.setPrefetchCameraView?.(view, view.id, validForMs);
        map?.triggerRepaint();
      }
      return view.id;
    },

    removePrefetchCameraView(id) {
      for (const runtime of runtimeUpdateOrder)
        runtime.setPrefetchCameraView?.(null, id);
      map?.triggerRepaint();
    },

    addRuntime(runtime) {
      if (disposed) return;
      const existing = runtimes.get(runtime.id);
      if (existing === runtime) return;
      if (existing) layer.removeRuntime(existing.id);
      runtimes.set(runtime.id, runtime);
      runtime.root.userData.renderAsOverlay = runtime.renderAsOverlay === true;
      mapStyleProjection.removeRuntime(runtime.id);
      runtimeUpdateOrder = [...runtimes.values()].sort(
        (a, b) => (b.updatePriority ?? 0) - (a.updatePriority ?? 0)
      );
      runtimeHost(runtime).add(runtime.root);
      placeRuntime(runtime);
      if (map) runtime.onAdd?.(map);
      map?.triggerRepaint();
    },

    removeRuntime(runtimeId) {
      const runtime = runtimes.get(runtimeId);
      if (!runtime) return;
      runtimes.delete(runtimeId);
      heldRuntimeIds.delete(runtimeId);
      syncToneMapping();
      mapStyleProjection.removeRuntime(runtimeId);
      runtimeUpdateOrder = runtimeUpdateOrder.filter(
        (candidate) => candidate !== runtime
      );
      runtime.root.removeFromParent();
      runtime.dispose();
      map?.triggerRepaint();
    },

    hasRuntime(runtimeId) {
      return runtimes.has(runtimeId);
    },

    setRuntimePresentationHeld(runtimeId, held) {
      if (heldRuntimeIds.has(runtimeId) === held) return;
      if (held) heldRuntimeIds.add(runtimeId);
      else heldRuntimeIds.delete(runtimeId);
      syncToneMapping();
      map?.triggerRepaint();
    },

    getScene() {
      return scene;
    },

    getRuntimes() {
      return [...runtimes.values()];
    },

    getLocalFrame() {
      return localFrameState.current;
    },

    getLocalFrameGroup() {
      return localFrameGroup;
    },

    getRenderer() {
      return renderer;
    },
    addScreenRenderPass(render) {
      screenRenderPasses.add(render);
      map?.triggerRepaint();
      return () => {
        screenRenderPasses.delete(render);
        map?.triggerRepaint();
      };
    },
    requestScreenRender() {
      map?.triggerRepaint();
    },
    runIdleRender(render) {
      return renderer !== null && runMapLibreIdleRender(map, render);
    },

    setAccumulationController(controller) {
      accumulationRuntime.setController(controller, map);
      syncToneMapping();
    },

    getMapStyleProjectionState() {
      return mapStyleProjection.getState(renderedFrames);
    },
    setMapStylePresentationEnabled(enabled) {
      mapStyleProjection.setEnabled(enabled);
    },
    setMapStyleProjectionVisible(visible) {
      mapStyleProjection.setVisible(visible);
    },

    projectLngLatToScene(
      lngLat,
      altitudeMeters = 0,
      target = new THREE.Vector3()
    ) {
      if (!originMerc || meterScale <= 0) return null;
      const coordinate = MercatorCoordinate.fromLngLat(lngLat, altitudeMeters);
      return target.set(
        (coordinate.x - originMerc.x) / meterScale,
        (coordinate.z - originMerc.z) / meterScale,
        (coordinate.y - originMerc.y) / meterScale
      );
    },

    projectSceneToLngLat(position) {
      if (!originMerc || meterScale <= 0) return null;
      const [x, y, z] =
        position instanceof THREE.Vector3
          ? [position.x, position.y, position.z]
          : position;
      const coordinate = new MercatorCoordinate(
        originMerc.x + x * meterScale,
        originMerc.y + z * meterScale,
        originMerc.z + y * meterScale
      );
      const lngLat = coordinate.toLngLat();
      return [lngLat.lng, lngLat.lat];
    },

    detach() {
      map?.off?.(MAPLIBRE_EVENT.RENDER, renderScreenPasses);
      if (map)
        publishMapLoadingProgress(map, MAP_LOADING_PHASE.SHADOW, layerId, 1);
      mapStyleProjection.dispose();
      meshGround.detach();
      for (const runtime of runtimes.values()) runtime.root.removeFromParent();
      depthRangeBridge?.dispose();
      depthRangeBridge = null;
      renderer?.dispose();
      renderer = null;
      map = null;
      originMerc = null;
      meterScale = 0;
      originLngLat = null;
      localFrameState.reset();
    },

    onAdd(mapInstance, gl) {
      map = mapInstance;
      map.on?.(MAPLIBRE_EVENT.RENDER, renderScreenPasses);
      zoomPrefetch.attach(map);
      const center = mapInstance.getCenter();
      originMerc = MercatorCoordinate.fromLngLat([center.lng, center.lat], 0);
      meterScale = originMerc.meterInMercatorCoordinateUnits();
      originLngLat = [center.lng, center.lat];
      localFrameState.refit(map, originLngLat, true);
      renderer = new THREE.WebGLRenderer({
        canvas: mapInstance.getCanvas(),
        context: gl,
      });
      mapStyleProjection.attach(mapInstance, renderer);
      meshGround.attach(renderer);
      depthRangeBridge = installRenderTargetDepthRangeBridge(renderer, gl);
      renderer.autoClear = false;
      syncToneMapping();
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      for (const runtime of runtimes.values()) {
        const host = runtimeHost(runtime);
        if (runtime.root.parent !== host) host.add(runtime.root);
        placeRuntime(runtime);
        runtime.onAdd?.(mapInstance);
      }
    },

    render(gl, options: CustomRenderMethodInput) {
      if (renderingPaused) return;
      if (!map || !renderer || !originMerc || meterScale <= 0) return;
      renderedFrames += 1;

      const mainMatrix = new THREE.Matrix4().fromArray(
        options.defaultProjectionData.mainMatrix as unknown as number[]
      );
      const localFromScene = new THREE.Matrix4()
        .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
        .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
        .multiply(rotationX);
      if (options.defaultProjectionData.projectionTransition > 0) {
        // Local tangent mount on MapLibre's sphere (not WGS84 ECEF).
        // Keep the resident scene unchanged; only its scene-to-clip mapping changes.
        const origin = originMerc.toLngLat();
        const radius = MAPLIBRE_EARTH_RADIUS;
        localFromScene
          .makeRotationY(degToRadNumeric(origin.lng))
          .multiply(
            new THREE.Matrix4().makeRotationX(degToRadNumeric(-origin.lat))
          )
          .multiply(new THREE.Matrix4().makeTranslation(0, 0, 1))
          .multiply(rotationX)
          .scale(new THREE.Vector3(1 / radius, 1 / radius, 1 / radius));
      }
      // LAYER LAB: the top-down picture is mercator; the globe mount is not
      updateLabFootprintMatrix(
        map,
        options.defaultProjectionData.projectionTransition > 0
          ? null
          : localFromScene
      );
      const sceneToClipMatrix = mainMatrix.multiply(localFromScene);

      syncSharedCanvasViewport(
        renderer,
        map.getCanvas(),
        viewport,
        cssViewport
      );
      // Same pose the MapLibre 3D Tiles layer works out for itself, so it
      // lives in the engine rather than here, see synthesizeLodCamera.
      const centerLngLat = map.getCenter();
      const centerElevation = map.getCenterElevation?.();
      const mapLibreTerrainElevation =
        typeof centerElevation === "number" && Number.isFinite(centerElevation)
          ? centerElevation
          : map.getTerrain()
          ? map.queryTerrainElevation(centerLngLat) ??
            map.getCameraTargetElevation()
          : 0;
      if (
        !synthesizeLodCamera(
          lodCamera,
          map,
          {
            originMerc,
            meterScale,
            viewport,
            centerElevationMeters: mapLibreTerrainElevation,
          },
          lookTarget
        )
      ) {
        return;
      }
      configureSharedRenderCamera(renderCamera, lodCamera, sceneToClipMatrix);

      const currentLocalFrame = localFrameState.refit(map, originLngLat);
      if (!currentLocalFrame) return;
      const frame: SharedThreeSceneFrame = {
        map,
        renderCamera,
        lodCamera,
        lookTarget,
        viewport,
        cssViewport,
        localFrame: currentLocalFrame,
        tileCameraViews: snapshotTileCameraViews([...tileCameraViews.values()]),
      };
      scene.updateMatrixWorld(true);
      for (const runtime of runtimeUpdateOrder) {
        runtime.update(frame);
      }
      zoomPrefetch.update(renderCamera, viewport);
      scene.updateMatrixWorld(true);

      const savedDepthRange: DepthRange = readMapLibreLayerDepthRange(map, gl);
      renderer.resetState();
      gl.depthRange(savedDepthRange[0], savedDepthRange[1]);
      if (
        !mapStyleProjection.capture(
          sceneToClipMatrix,
          accumulationRuntime.controller !== null
        )
      )
        return;
      if (
        runtimeUpdateOrder.some(
          (runtime) =>
            !heldRuntimeIds.has(runtime.id) &&
            (runtime.providesTerrain === true ||
              (runtime.providesTerrain !== false &&
                Boolean(runtime.receivesMapStyleTexture)))
        )
      ) {
        // Explicit building-only receivers retain MapLibre's ground. Otherwise
        // the visible ground belongs to Three. Keep MapLibre's color only
        // in the captured texture; discard its competing fill, DEM and skirts.
        // MapLibre's sky above the horizon is not ground and stays.
        clearMapStyleGroundBeforeThreeTerrain(
          gl,
          savedDepthRange,
          true,
          THREE_RESET_CLEAR_COLOR,
          readSkyHorizonRow(map)
        );
      }

      // A held runtime stays out of this frame; MapLibre's own ground and
      // whatever else is presented remain as they were.
      const heldRoots = runtimeUpdateOrder.flatMap((runtime) =>
        heldRuntimeIds.has(runtime.id) && runtime.root.visible
          ? [runtime.root]
          : []
      );
      for (const root of heldRoots) root.visible = false;
      try {
        accumulationRuntime.render(renderer, scene, frame, {
          styleEpoch: mapStyleProjection.epoch,
          overlayRoots: runtimeUpdateOrder
            .filter((runtime) => runtime.renderAsOverlay)
            .map((runtime) => runtime.root),
          overlayRenderers: new Map(
            runtimeUpdateOrder
              .filter(
                (runtime) => runtime.renderAsOverlay && runtime.renderOverlay
              )
              .map((runtime) => [runtime.root, runtime.renderOverlay!])
          ),
          presentationRevision: [
            ...gazetteerAreaRevision(map),
            ...runtimeUpdateOrder
              .filter(
                (runtime) =>
                  !runtime.renderAsOverlay && runtime.getPresentationRevision
              )
              .map(
                (runtime) =>
                  `${runtime.id}:${runtime.getPresentationRevision!()}`
              ),
            // Releasing a hold changes the picture like new content does.
            ...[...heldRuntimeIds].map((id) => `held:${id}`),
          ].join("|"),
          depthRangeBridge,
          depthRange: savedDepthRange,
        });
      } finally {
        for (const root of heldRoots) root.visible = true;
      }
      if (depthRangeBridge) meshGround.draw(depthRangeBridge, savedDepthRange);
      clearDepthForMapStyleOverlays(gl, savedDepthRange);
    },

    onRemove() {
      map?.off?.(MAPLIBRE_EVENT.RENDER, renderScreenPasses);
      zoomPrefetch.detach();
      accumulationRuntime.dispose();
      if (map)
        publishMapLoadingProgress(
          map,
          MAP_LOADING_PHASE.SHADOW,
          layerId,
          1,
          false
        );
      mapStyleProjection.dispose();
      meshGround.detach();
      if (map) setSharedThreeShadedPresentation(map, false);
      depthRangeBridge?.dispose();
      depthRangeBridge = null;
      renderer?.dispose();
      renderer = null;
      map = null;
    },

    dispose() {
      map?.off?.(MAPLIBRE_EVENT.RENDER, renderScreenPasses);
      screenRenderPasses.clear();
      zoomPrefetch.detach();
      accumulationRuntime.dispose();
      if (disposed) return;
      if (map)
        publishMapLoadingProgress(
          map,
          MAP_LOADING_PHASE.SHADOW,
          layerId,
          1,
          false
        );
      mapStyleProjection.dispose();
      meshGround.dispose();
      if (map) setSharedThreeShadedPresentation(map, false);
      disposed = true;
      for (const runtime of runtimes.values()) runtime.dispose();
      runtimes.clear();
      tileCameraViews.clear();
      scene.clear();
      depthRangeBridge?.dispose();
      depthRangeBridge = null;
      renderer?.dispose();
      renderer = null;
      map = null;
    },
  };

  return layer;
};
