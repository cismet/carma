import { useEffect, useMemo, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { createSelector } from "@reduxjs/toolkit";

import {
  ADDON_MAP_VIEW,
  createShadowTextureLayer,
  getAddonKind,
  getLayerLaunchedAddons,
  isAddonInMapView,
  resolveShadowTextureAddon,
  SHADOW_TEXTURE_LAYER_ID,
  SHADOW_TOOLS_INTERACTION_ID,
  useAddonState,
  usePersistedAddonOverrides,
  useRouteAddons,
  type AddonMapView,
} from "@carma-mapping/addons";

import {
  createShadowSimulationLayer,
  resolveShadowSimulationAddon,
  SHADOW_SIMULATION_LAYER_ID,
} from "../helper/shadow-simulation-layer";
import {
  appendLayer,
  getLayers,
  getLayerStack,
  removeLayer,
  setActiveInteractionButtonID,
  setActiveInteractionLayerID,
  updateLayer,
} from "../store/slices/mapping";
import { useIs3dView } from "./useIs3dView";

export { SHADOW_SIMULATION_LAYER_ID } from "../helper/shadow-simulation-layer";
export { SHADOW_TEXTURE_LAYER_ID } from "@carma-mapping/addons";

/**
 * The layer whose style launched the shadow texture, if one did. That layer is
 * the face of the shadows: its button carries their controls and no row of
 * their own is added.
 */
export const getShadowTextureLauncherId = createSelector(
  [getLayers],
  (layers) =>
    getLayerLaunchedAddons(layers).find(
      ({ entry }) => getAddonKind(entry) === "shadowTexture"
    )?.layerId
);

/**
 * Whether the shadows belong in the given map view, judged by the addon their
 * row stands for (the texture before the simulation, as the row picks it). A
 * shadow addon limited to other views (`mapViews`) is not mounted there, so
 * neither its row nor its loading bar is shown. True when the route has no
 * shadows at all.
 */
export const useShadowsInMapView = (mapView: AddonMapView): boolean => {
  const routeAddons = useRouteAddons();
  const [addonOverrides] = usePersistedAddonOverrides();
  return useMemo(() => {
    const addon =
      resolveShadowTextureAddon(routeAddons, addonOverrides) ??
      resolveShadowSimulationAddon(routeAddons, addonOverrides);
    return !addon || isAddonInMapView(addon, mapView);
  }, [addonOverrides, mapView, routeAddons]);
};

export const useShadowSimulationLayerButton = () => {
  const dispatch = useDispatch();
  const layerStack = useSelector(getLayerStack);
  const launcherId = useSelector(getShadowTextureLauncherId);
  const routeAddons = useRouteAddons();
  const [addonOverrides] = usePersistedAddonOverrides();
  const [shadowState, setShadowState] = useAddonState("shadowSimulation");
  const shadowEnabled = shadowState?.enabled ?? false;
  const wasEnabled = useRef(false);
  const inMapView = useShadowsInMapView(
    useIs3dView() ? ADDON_MAP_VIEW.THREE_D : ADDON_MAP_VIEW.FLAT
  );

  const shadowAddon = useMemo(
    () => resolveShadowSimulationAddon(routeAddons, addonOverrides),
    [addonOverrides, routeAddons]
  );
  const textureAddon = useMemo(
    () => resolveShadowTextureAddon(routeAddons, addonOverrides),
    [addonOverrides, routeAddons]
  );
  const shadowLayer = useMemo(
    () =>
      createShadowTextureLayer(textureAddon, shadowEnabled) ??
      createShadowSimulationLayer(shadowAddon, shadowEnabled),
    [shadowAddon, shadowEnabled, textureAddon]
  );

  useEffect(() => {
    if (launcherId) {
      // the launching layer's button is the shadows' row
      wasEnabled.current = shadowEnabled;
      for (const rowId of [
        SHADOW_SIMULATION_LAYER_ID,
        SHADOW_TEXTURE_LAYER_ID,
      ]) {
        if (layerStack.some((entry) => entry.id === rowId)) {
          dispatch(removeLayer(rowId));
        }
      }
      return;
    }
    if (!inMapView) {
      // The shadows are not mounted in this view: their row goes with them.
      // `enabled` stays as it is, so the row and the shadows come back with
      // the view, and `wasEnabled` too, so coming back is no switching on.
      for (const rowId of [
        SHADOW_SIMULATION_LAYER_ID,
        SHADOW_TEXTURE_LAYER_ID,
      ]) {
        if (layerStack.some((entry) => entry.id === rowId)) {
          dispatch(removeLayer(rowId));
        }
      }
      return;
    }
    const layerId = shadowLayer?.id;
    const layerIndex = layerStack.findIndex((entry) => entry.id === layerId);
    const currentLayer = layerIndex >= 0 ? layerStack[layerIndex] : undefined;
    const justEnabled = shadowEnabled && !wasEnabled.current;
    wasEnabled.current = shadowEnabled;
    // Switching the shadows on opens the panel with the sun's date and time,
    // the one their row's readout opens. A row coming back with its map view
    // leaves the panels alone.
    const openSunPanel = (id: string) => {
      dispatch(setActiveInteractionLayerID(id));
      dispatch(setActiveInteractionButtonID(SHADOW_TOOLS_INTERACTION_ID));
    };

    for (const staleId of [
      SHADOW_SIMULATION_LAYER_ID,
      SHADOW_TEXTURE_LAYER_ID,
    ]) {
      if (
        staleId !== layerId &&
        layerStack.some((entry) => entry.id === staleId)
      ) {
        dispatch(removeLayer(staleId));
      }
    }

    if (!shadowLayer) {
      if (shadowEnabled) {
        setShadowState((previous) => {
          if (!previous || !previous.enabled) return previous!;
          return { ...previous, enabled: false };
        });
      }
      return;
    }

    if (shadowEnabled && !currentLayer) {
      dispatch(appendLayer(shadowLayer));
      if (justEnabled) {
        openSunPanel(shadowLayer.id);
      }
      return;
    }

    if (!currentLayer || currentLayer.type === "group") {
      return;
    }

    // The layer stack keeps the target addon's config for the secondary UI.
    // Refresh it when route/HMR config changes; otherwise the headless runtime
    // and the visible controls can operate on different terrain sources.
    if (
      currentLayer.tools?.[0] !== shadowLayer.tools?.[0] ||
      currentLayer.title !== shadowLayer.title ||
      currentLayer.description !== shadowLayer.description
    ) {
      dispatch(
        updateLayer({
          ...currentLayer,
          title: shadowLayer.title,
          description: shadowLayer.description,
          tools: shadowLayer.tools,
        })
      );
      // `wasEnabled` has moved on, the next run would not see the switch
      if (justEnabled) {
        openSunPanel(shadowLayer.id);
      }
      return;
    }

    if (currentLayer.visible !== shadowEnabled) {
      dispatch(updateLayer({ ...currentLayer, visible: shadowEnabled }));
    }

    if (justEnabled) {
      openSunPanel(shadowLayer.id);
    }
  }, [
    dispatch,
    inMapView,
    launcherId,
    layerStack,
    setShadowState,
    shadowAddon,
    shadowEnabled,
    shadowLayer,
  ]);
};
