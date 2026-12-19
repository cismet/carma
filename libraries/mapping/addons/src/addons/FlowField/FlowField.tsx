import { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faWater } from "@fortawesome/free-solid-svg-icons";
import { Tooltip } from "antd";

import { claimClick } from "@carma-mapping/engines/maplibre";
import {
  Control,
  ControlButtonStyler,
  type Positions,
} from "@carma-mapping/map-controls-layout";

import {
  useCreateFlowLayer,
  type FlowLayerHandle,
  type FlowVolumeTuning,
} from "../../lib/caged-addons";
import type { AddonComponentProps } from "../../lib/registry";
import { placeAtSlot, useStyleSlot } from "../../lib/style-slot";
import {
  BACKDROP_LAYER_ID,
  createBackdropLayer,
  type BackdropLayerHandle,
} from "./backdrop-layer";
import {
  createFlowSlotLayer,
  type FlowSlotLayerHandle,
} from "./flow-slot-layer";
import { attachToSharedScene } from "./flow-scene-host";
import { getSharedRasterCache } from "./raster-cache";
import {
  hasFlowFieldSource,
  useFlowFieldActions,
  useFlowFieldLauncher,
  type FlowFieldDefinition,
} from "./flowfield-actions";

/**
 * The engine of a flow-field animation: it owns the map layer and reports the
 * zoom gate back into the channel.
 *
 * It brings no scenario of its own. A route that wants one on the map declares
 * it in full in the config; a route that mounts the bare kind gets an idle
 * engine that a workflow card launches a scenario into, through
 * `useFlowFieldLauncher`. There is no implicit demo.
 *
 * Unlike the time series this has no open fallback. The whole animation is
 * caged, so without cage the engine mounts nothing at all and the map is simply
 * as it was. The backdrop raster is the exception: it is ordinary WMS and is
 * drawn either way, since it is the rain hazard map's standing-water layer
 * rather than part of the animation.
 *
 * The component draws no panel and, by default, no control button: the
 * animation announces itself with its row in the layer bar.
 */

export type FlowFieldConfig = Partial<FlowFieldDefinition> & {
  /** whether a config-declared scenario goes on the map at mount. Default: true */
  startEnabled?: boolean;
  /**
   * Whether the control column gets a button toggling the animation. Default:
   * false; the layer-bar row is the addon's face, the button is opt-in.
   */
  showControl?: boolean;
  /** Corner the button is registered in. Default: "topleft" */
  controlPosition?: Positions;
  /** Sort order within that corner. Default: 84 */
  controlOrder?: number;
  /**
   * MapLibre layer the backdrop raster is inserted before, e.g. to sit under
   * labels. It does not reach the particles; what places them is a style's
   * `flowField` slot (`style-slot.ts`), and without one they are on top.
   */
  beforeId?: string;
  /**
   * `localStorage` key the launched scenario is kept under, so it is back on
   * the map after a reload. Default: one key shared by every route.
   */
  storageKey?: string;
  /**
   * Take the u/v rasters from the browser's http cache whatever their age
   * (`raster-cache.ts`), so a view shown before is not loaded again. A setting
   * of the host, not of the scenario: it is not stored with the launch and
   * does not travel with a scene; the geoportal sets it for a map opened with
   * `cache=forced`. Default: false.
   */
  cacheRasters?: boolean;
};

/** geoportal's topleft column: highlighting 70, comparison 75, terrain 80, time series 85 */
const DEFAULT_CONTROL_POSITION: Positions = "topleft";
const DEFAULT_CONTROL_ORDER = 84;

/** the layer id of the stand-in WMS drawn while cage is absent */
const FALLBACK_LAYER_ID = "flow-field-fallback";

/** the class name carma gives cage's particle canvas, to find it by */
const PARTICLES_CANVAS_CLASS = "flow-field-particles";

/** the custom layer the particle canvas is drawn through */
const PARTICLES_LAYER_ID = "flow-field-particles-layer";

/**
 * What a style's slot holds, bottom to top: the scenario's raster, the arrows
 * standing in for cage, the particles.
 */
const SLOT_LAYER_IDS = [
  BACKDROP_LAYER_ID,
  FALLBACK_LAYER_ID,
  PARTICLES_LAYER_ID,
];

/** the name of the placeholder a style marks the particles' place with */
const FLOW_FIELD_SLOT = "flowField";

/** a press that moved further than this, in CSS pixels, was a drag */
const CLICK_TOLERANCE_PX = 3;

const ON_COLOR = "#1677ff";
const OFF_COLOR = "#000000";

export const FlowField = ({
  config = {},
  libreMap,
}: AddonComponentProps<"flowField">) => {
  const {
    title,
    service: configService,
    scenario: configScenario,
    layerPostfix: configLayerPostfix,
    uvCorrection: configUvCorrection,
    minZoom: configMinZoom,
    animateWhileMoving: configAnimateWhileMoving,
    opacity: configOpacity,
    viewportBuffer: configViewportBuffer,
    debounceMs: configDebounceMs,
    occlusion: configOcclusion,
    altitudeM: configAltitudeM,
    levels: configLevels,
    levelSpacingM: configLevelSpacingM,
    renderer: configRenderer,
    maxFps: configMaxFps,
    params: configParams,
    backdrop: configBackdrop,
    fallback: configFallback,
    preload: configPreload,
    volume: configVolume,
    permanent: configPermanent,
    anchorLayerId: configAnchorLayerId,
    startEnabled = true,
    showControl = false,
    controlPosition = DEFAULT_CONTROL_POSITION,
    controlOrder = DEFAULT_CONTROL_ORDER,
    beforeId,
    cacheRasters = false,
  } = config;

  const {
    isOn,
    toggle,
    service,
    scenario,
    layerPostfix,
    uvCorrection,
    minZoom,
    animateWhileMoving,
    opacity,
    viewportBuffer,
    debounceMs,
    occlusion,
    altitudeM,
    levels,
    levelSpacingM,
    renderer,
    maxFps,
    params,
    backdrop,
    fallback,
    preload,
    volume,
    anchorLayerId,
    isHidden,
    setOn,
    setActive,
    setLoading,
    setVolumeState,
    pickedVolume,
    setPickedVolume,
    volumeZoomRequest,
  } = useFlowFieldActions();

  const { startField } = useFlowFieldLauncher();

  // the preload's urls rather than its object, so a restored state with the
  // same files does not count as a change and rebuild the layer
  const preloadU = preload?.u;
  const preloadV = preload?.v;
  // the same for the volume: its file, its colours and its height range, as
  // values. Only the file reaches the mount effect; the rest goes to the
  // running layer (`setVolume`), so trying a colour does not load the file
  // again.
  const volumeUrl = volume?.url;
  const volumeColors = volume?.heightColors?.join("|");
  const volumeMinHeightM = volume?.minHeightM;
  const volumeMaxHeightM = volume?.maxHeightM;
  const volumeColorBy = volume?.colorBy;
  const volumeSpeedColors = volume?.speedColors?.join("|");
  const volumeMaxSpeedMps = volume?.maxSpeedMps;
  /** the volume's tuning rebuilt from the values above */
  const volumeTuning = (): FlowVolumeTuning => ({
    heightColors: volumeColors ? volumeColors.split("|") : undefined,
    minHeightM: volumeMinHeightM,
    maxHeightM: volumeMaxHeightM,
    colorBy: volumeColorBy,
    speedColors: volumeSpeedColors ? volumeSpeedColors.split("|") : undefined,
    maxSpeedMps: volumeMaxSpeedMps,
  });
  const volumeTuningRef = useRef(volumeTuning);
  volumeTuningRef.current = volumeTuning;

  // the flag-aware factory, so `?ff=nocage` exercises the absent case without
  // unlinking the cage submodule
  const createFlowLayer = useCreateFlowLayer();

  const layerRef = useRef<FlowLayerHandle | null>(null);
  // the same handle as state, for the effect that wraps its canvas
  const [particles, setParticles] = useState<FlowLayerHandle | null>(null);
  const slotLayerRef = useRef<FlowSlotLayerHandle | null>(null);
  const backdropRef = useRef<BackdropLayerHandle | null>(null);
  const fallbackRef = useRef<BackdropLayerHandle | null>(null);

  // read the live opacity without making the mount effect depend on it, which
  // would tear the layer down and rebuild it on every slider nudge
  const opacityRef = useRef(opacity);
  opacityRef.current = opacity;

  // Where a style wants the particles. The style's own opacity slider reaches
  // its layers through their paint; the particles, backdrop and arrows are not
  // its layers, so it reaches them through the placeholder.
  const slot = useStyleSlot(libreMap, FLOW_FIELD_SLOT, anchorLayerId);
  const isHiddenRef = useRef(isHidden);
  isHiddenRef.current = isHidden;
  const slotOpacity = slot?.opacity ?? 1;
  const slotOpacityRef = useRef(slotOpacity);
  slotOpacityRef.current = slotOpacity;
  const maxFpsRef = useRef(maxFps);
  maxFpsRef.current = maxFps;

  // The same for the drawing parameters. The caged layer takes them through
  // `setParams` without refetching anything, so a tuning slider must not reach
  // the mount effect: a rebuild there would ask the rasterfari for the
  // velocity field again on every pixel of the drag.
  const paramsRef = useRef(params);
  paramsRef.current = params;

  // And for the height, which only the webgl drawing has and takes on a
  // running layer (`setAltitudeM`). The canvas draws on the ground.
  const altitudeRef = useRef(altitudeM);
  altitudeRef.current = altitudeM;
  // The stacked copies of the field go the same way (`setLevels`).
  const levelsRef = useRef({ levels, levelSpacingM });
  levelsRef.current = { levels, levelSpacingM };

  /**
   * A route that declares its scenario in full gets it on the map at mount;
   * the teardown takes it off again, so suspending the kind in the addon
   * manager does not leave the layer-bar row behind. A config without a
   * scenario makes this a no-op and the engine idles until a workflow launches
   * one.
   */
  useEffect(() => {
    if (
      !startEnabled ||
      !configScenario ||
      !hasFlowFieldSource({ service: configService, preload: configPreload })
    ) {
      return undefined;
    }
    startField({
      title: title ?? "Fließwege",
      service: configService,
      scenario: configScenario,
      layerPostfix: configLayerPostfix,
      uvCorrection: configUvCorrection,
      minZoom: configMinZoom,
      animateWhileMoving: configAnimateWhileMoving,
      opacity: configOpacity,
      viewportBuffer: configViewportBuffer,
      debounceMs: configDebounceMs,
      occlusion: configOcclusion,
      altitudeM: configAltitudeM,
      levels: configLevels,
      levelSpacingM: configLevelSpacingM,
      renderer: configRenderer,
      maxFps: configMaxFps,
      params: configParams,
      backdrop: configBackdrop,
      fallback: configFallback,
      preload: configPreload,
      volume: configVolume,
      permanent: configPermanent,
      anchorLayerId: configAnchorLayerId,
    });
    return () => setOn(false);
  }, [
    startEnabled,
    title,
    configService,
    configScenario,
    configLayerPostfix,
    configUvCorrection,
    configMinZoom,
    configAnimateWhileMoving,
    configOpacity,
    configViewportBuffer,
    configDebounceMs,
    configOcclusion,
    configAltitudeM,
    configLevels,
    configLevelSpacingM,
    configRenderer,
    configMaxFps,
    configParams,
    configBackdrop,
    configFallback,
    configPreload,
    configVolume,
    configPermanent,
    configAnchorLayerId,
    startField,
    setOn,
  ]);

  // The backdrop is independent of cage, so it mounts on its own. Added first
  // so the particles, added after, paint over it.
  useEffect(() => {
    if (!libreMap || !isOn || isHidden || !backdrop) {
      return undefined;
    }
    backdropRef.current = createBackdropLayer({
      map: libreMap,
      wmsUrl: backdrop.wmsUrl,
      layers: backdrop.layers,
      styles: backdrop.styles,
      opacity: backdrop.opacity,
      beforeId,
    });
    return () => {
      backdropRef.current?.destroy();
      backdropRef.current = null;
    };
  }, [libreMap, isOn, isHidden, backdrop, beforeId]);

  // Without cage nothing animates. A route or card that declares a `fallback`
  // gets that WMS instead, the scenario's direction arrows in the rain hazard
  // map's case; with cage present this effect never mounts anything.
  useEffect(() => {
    if (!libreMap || !isOn || isHidden || createFlowLayer || !fallback) {
      return undefined;
    }
    fallbackRef.current = createBackdropLayer({
      map: libreMap,
      wmsUrl: fallback.wmsUrl,
      layers: fallback.layers,
      styles: fallback.styles,
      opacity: fallback.opacity,
      beforeId,
      id: FALLBACK_LAYER_ID,
    });
    return () => {
      fallbackRef.current?.destroy();
      fallbackRef.current = null;
    };
  }, [libreMap, isOn, isHidden, createFlowLayer, fallback, beforeId]);

  // Mount the caged particle layer. Without cage `createFlowLayer` is
  // undefined and this whole effect is a no-op, which is the intended
  // degradation: no animation, and the `fallback` above if one is declared.
  useEffect(() => {
    if (
      !libreMap ||
      !isOn ||
      !createFlowLayer ||
      !scenario ||
      !(service || (preloadU && preloadV))
    ) {
      return undefined;
    }

    let disposed = false;
    const handle = createFlowLayer({
      map: libreMap,
      service: service || undefined,
      scenario,
      layerPostfix,
      uvCorrection,
      minZoom,
      animateWhileMoving,
      viewportBuffer,
      debounceMs,
      occlusion,
      altitudeM: altitudeRef.current,
      levels: levelsRef.current.levels,
      levelSpacingM: levelsRef.current.levelSpacingM,
      renderer,
      // the shared scene clears its depth when it is done, so the particles
      // are only hidden by buildings when drawn from inside its frame; a
      // volume is always drawn in the 3D frame
      attach:
        renderer === "webgl" || volumeUrl
          ? attachToSharedScene(libreMap)
          : undefined,
      params: paramsRef.current,
      id: PARTICLES_CANVAS_CLASS,
      fetchBuffer: cacheRasters ? getSharedRasterCache() : undefined,
      preload: preloadU && preloadV ? { u: preloadU, v: preloadV } : undefined,
      volume: volumeUrl
        ? { url: volumeUrl, ...volumeTuningRef.current() }
        : undefined,
      onVolumeState: (next) => {
        if (!disposed) setVolumeState(next);
      },
      onActiveChange: (active) => {
        if (!disposed) setActive(active);
      },
      onLoadingChange: (loading) => {
        if (!disposed) setLoading(loading);
      },
      onError: (error) => {
        console.error("[FLOW FIELD] velocity field request failed", error);
      },
    });
    layerRef.current = handle;
    setParticles(handle);

    // cage's canvas, an overlay on top of everything until a slot wraps it
    handle.setOpacity(opacityRef.current * slotOpacityRef.current);
    if (isHiddenRef.current) {
      handle.setVisible(false);
    }

    return () => {
      disposed = true;
      slotLayerRef.current?.destroy();
      slotLayerRef.current = null;
      handle.destroy();
      layerRef.current = null;
      setParticles(null);
      // the gate state belongs to a layer that no longer exists
      setActive(false);
      setLoading(false);
      setVolumeState(null);
      setPickedVolume(null);
    };
  }, [
    libreMap,
    isOn,
    createFlowLayer,
    service,
    scenario,
    layerPostfix,
    uvCorrection,
    minZoom,
    animateWhileMoving,
    viewportBuffer,
    debounceMs,
    occlusion,
    renderer,
    cacheRasters,
    preloadU,
    preloadV,
    volumeUrl,
    setActive,
    setLoading,
    setVolumeState,
    setPickedVolume,
  ]);

  /**
   * Push the drawing parameters down separately, for the reason `paramsRef`
   * states. Sent whole rather than as the keys that changed: `setParams` merges
   * into what the layer holds, so a key going back to cage's default has to be
   * sent as that default or the layer would keep the tuned value.
   */
  useEffect(() => {
    layerRef.current?.setParams(params);
  }, [params]);

  useEffect(() => {
    layerRef.current?.setAltitudeM?.(altitudeM);
  }, [altitudeM]);

  useEffect(() => {
    layerRef.current?.setLevels?.(levels, levelSpacingM);
  }, [levels, levelSpacingM]);

  // A volume's colours and height range, on the running layer. Sent whole,
  // like the parameters: a key that goes back to its default has to arrive
  // as absent.
  useEffect(() => {
    layerRef.current?.setVolume?.(volumeTuningRef.current());
  }, [
    volumeColors,
    volumeMinHeightM,
    volumeMaxHeightM,
    volumeColorBy,
    volumeSpeedColors,
    volumeMaxSpeedMps,
  ]);

  useEffect(() => {
    slotLayerRef.current?.setMaxFps(maxFps);
  }, [maxFps]);

  // The eye of the launching layer: the particles stop and go off the map,
  // and stay launched, so they are back the moment the eye is.
  useEffect(() => {
    layerRef.current?.setVisible(!isHidden);
    slotLayerRef.current?.setVisible(!isHidden);
  }, [isHidden]);

  // The box looks selected for as long as the host shows the picked volume.
  const isVolumePicked = pickedVolume !== null;
  const pickedRef = useRef(isVolumePicked);
  pickedRef.current = isVolumePicked;
  useEffect(() => {
    particles?.setVolumeSelected?.(isVolumePicked);
  }, [particles, isVolumePicked]);

  // A click anywhere in a volume's box is answered here, before MapLibre
  // dispatches it, so the engine's own selection (WMS feature info and all)
  // leaves it alone. Like any other object on the map, the first click
  // selects it (the host's info box gets the volume) and a click on the
  // selected box zooms to it: the whole box in view.
  // A capture listener on the canvas container runs ahead of MapLibre's own;
  // a press that moved is a drag ending on the canvas, not a click.
  useEffect(() => {
    if (!libreMap || !particles?.pickVolumeAt) return undefined;
    const container = libreMap.getCanvasContainer();
    let pressedAt: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent): void => {
      pressedAt = { x: event.clientX, y: event.clientY };
    };
    const onClick = (event: MouseEvent): void => {
      if (
        pressedAt &&
        Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) >
          CLICK_TOLERANCE_PX
      ) {
        return;
      }
      const rect = libreMap.getCanvas().getBoundingClientRect();
      const info = particles.pickVolumeAt?.({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      if (!info) return;
      claimClick(event);
      if (pickedRef.current) particles.zoomToVolume?.();
      else setPickedVolume(info);
    };
    container.addEventListener("pointerdown", onPointerDown, true);
    container.addEventListener("click", onClick, true);
    return () => {
      container.removeEventListener("pointerdown", onPointerDown, true);
      container.removeEventListener("click", onClick, true);
    };
  }, [libreMap, particles, setPickedVolume]);

  // The host's zoom link on the picked volume; only a new request zooms, not
  // the count a remounted layer finds in the channel.
  const zoomRequestRef = useRef(volumeZoomRequest);
  useEffect(() => {
    if (volumeZoomRequest === zoomRequestRef.current) return;
    zoomRequestRef.current = volumeZoomRequest;
    particles?.zoomToVolume?.();
  }, [particles, volumeZoomRequest]);

  // Push opacity down separately, so changing it never rebuilds the layer.
  useEffect(() => {
    const total = opacity * slotOpacity;
    if (slotLayerRef.current) {
      slotLayerRef.current.setOpacity(total);
    } else {
      layerRef.current?.setOpacity(total);
    }
    backdropRef.current?.setOpacity((backdrop?.opacity ?? 0.85) * total);
    fallbackRef.current?.setOpacity((fallback?.opacity ?? 0.85) * total);
  }, [opacity, slotOpacity, backdrop, fallback]);

  // Keep the particles, and whatever raster came with them, at the style's
  // slot. Each of them puts itself back on the map after a style swap, on top;
  // the swap and every reorder fire `styledata`, which moves them back under
  // the placeholder. Without a slot they stay where they were added.
  const placeholderId = slot?.placeholderId;
  useEffect(() => {
    if (!libreMap || !isOn || !placeholderId) {
      return undefined;
    }
    const place = () => placeAtSlot(libreMap, SLOT_LAYER_IDS, placeholderId);
    place();
    libreMap.on("styledata", place);
    return () => {
      libreMap.off("styledata", place);
    };
  }, [libreMap, isOn, placeholderId, createFlowLayer, backdrop, fallback]);

  // With a slot, draw cage's canvas as a layer of the map, so it has a place
  // in the layer order. Without one it stays the overlay it always was: a
  // layer placed nowhere would sit wherever it was added, under every layer
  // added after it. If cage ever stops putting the canvas where it is looked
  // for, the particles stay the overlay as well. The webgl drawing has no
  // canvas: its place is the 3D scene, whatever the slot says.
  const hasSlot =
    placeholderId !== undefined && renderer !== "webgl" && !volumeUrl;
  useEffect(() => {
    if (!libreMap || !particles || !hasSlot) {
      return undefined;
    }
    const canvas = libreMap
      .getCanvasContainer()
      .querySelector<HTMLCanvasElement>(`canvas.${PARTICLES_CANVAS_CLASS}`);
    if (!canvas) {
      console.warn(
        "[FLOW FIELD] cage's particle canvas was not found; the particles " +
          "are drawn over the map instead of at their place in the layer order"
      );
      return undefined;
    }
    const slotLayer = createFlowSlotLayer({
      map: libreMap,
      canvas,
      id: PARTICLES_LAYER_ID,
      maxFps: maxFpsRef.current,
      isActive: () => particles.isActive(),
    });
    // the canvas is only the layer's source now; the layer does the fading
    particles.setOpacity(1);
    slotLayer.setOpacity(opacityRef.current * slotOpacityRef.current);
    slotLayer.setVisible(!isHiddenRef.current);
    slotLayerRef.current = slotLayer;
    return () => {
      // the mount effect's teardown may have been first, with the handle
      if (slotLayerRef.current !== slotLayer) return;
      slotLayer.destroy();
      slotLayerRef.current = null;
      particles.setOpacity(opacityRef.current * slotOpacityRef.current);
    };
  }, [libreMap, particles, hasSlot]);

  if (!libreMap || !showControl) {
    return null;
  }

  return (
    <Control position={controlPosition} order={controlOrder}>
      <Tooltip
        title={isOn ? "Fließwege ausblenden" : "Fließwege anzeigen"}
        placement="right"
      >
        <ControlButtonStyler onClick={toggle} dataTestId="flow-field-control">
          <FontAwesomeIcon
            icon={faWater}
            style={{ color: isOn ? ON_COLOR : OFF_COLOR }}
          />
        </ControlButtonStyler>
      </Tooltip>
    </Control>
  );
};
