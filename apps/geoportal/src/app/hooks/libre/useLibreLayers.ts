import { useMemo, useRef } from "react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";

import {
  conditionRouteOf,
  isShownByCondition,
  useAddonState,
  useMeasurement3dRuntimeServices,
} from "@carma-mapping/addons";
import type { LibreLayer } from "@carma-mapping/core";
import { markBakedLightingStyle } from "@carma-mapping/engines/maplibre";

import { geoportalBackgroundToLibreLayers } from "../../components/GeoportalMap/geoportalBackgroundToLibreLayers";
import {
  geoportalLayersToLibreLayers,
  isAppOwnedLayer,
  layerIsStandaloneMesh,
} from "../../components/GeoportalMap/geoportalLayersToLibreLayers";
import {
  backgroundConfig,
  findBackgroundCategory,
  getLibre3dOption,
  toBackgroundLayer,
} from "../../config/backgroundConfig";
import {
  getBackground3dMainOpacity,
  getBackground3dOpacityByCategory,
  getBackgroundLayer,
  getLayers,
  getSelected3dByCategory,
} from "../../store/slices/mapping";
import { getLibre3d, getLibre3dTransition } from "../../store/slices/ui";
import { resolveBackground3dOpacity } from "./useBackground3dOpacity";

export const useLibreLayers = (): LibreLayer[] => {
  const geoportalLayers = useSelector(getLayers);
  const backgroundLayer = useSelector(getBackgroundLayer);
  const libre3d = useSelector(getLibre3d);
  const libre3dTransition = useSelector(getLibre3dTransition);
  const selected3dByCategory = useSelector(getSelected3dByCategory);
  const background3dOpacityByCategory = useSelector(
    getBackground3dOpacityByCategory
  );
  const background3dMainOpacity = useSelector(getBackground3dMainOpacity);
  const { namedLayers } = backgroundConfig;
  const [shadowState] = useAddonState("shadowSimulation");
  const { pathname, search } = useLocation();
  // Saved 3D measurement sets leave the flat map only while the 3D
  // measurement runtime draws them (a mesh is drawn); without it their flat
  // style stays, as where the addon does not run.
  const measurement3dDrawsSavedSets =
    useMeasurement3dRuntimeServices() !== null;

  // a layer's "conditionalLayer" tool keeps it off the map unless the route or
  // the hash query asks for it; the stack itself is left as it is
  const drawnLayers = useMemo(() => {
    const context = {
      route: conditionRouteOf(pathname),
      params: Object.fromEntries(new URLSearchParams(search)),
    };
    return geoportalLayers.filter((layer) =>
      isShownByCondition(layer, context)
    );
  }, [geoportalLayers, pathname, search]);

  const computedLibreLayers = useMemo(() => {
    // the mesh decisions look at what is drawn, so a layer its condition keeps
    // off the map neither holds the base map nor takes it away
    const userLayers = drawnLayers.filter(
      (layer) => layer.visible && !isAppOwnedLayer(layer)
    );
    const standaloneMeshOnly =
      userLayers.length > 0 && userLayers.every(layerIsStandaloneMesh);
    // while leaving, the 3D styles and their base map stay so the camera
    // stays free until it is flat
    const category3d =
      (libre3d || libre3dTransition) && backgroundLayer
        ? findBackgroundCategory(backgroundLayer.id)
        : undefined;
    const option3d = getLibre3dOption(
      category3d,
      selected3dByCategory[backgroundLayer.id]
    );
    const styles3d =
      (shadowState?.enabled === true && option3d?.shadowStyles) ||
      option3d?.styles;
    const opacity3d = option3d
      ? resolveBackground3dOpacity(
          option3d,
          background3dOpacityByCategory[backgroundLayer.id],
          background3dMainOpacity
        )
      : undefined;
    const main3d = opacity3d?.main ?? 1;
    // 3D has base maps of its own, and the 2D one never lies under the 3D
    // styles: entering, the 3D base is there from the first frame; leaving,
    // it stays until the camera is flat and the 3D styles go
    const shownBackground = option3d
      ? option3d.base && {
          ...toBackgroundLayer(option3d.base),
          id: backgroundLayer.id,
          opacity: (backgroundLayer.opacity ?? 1) * main3d,
          visible: backgroundLayer.visible,
        }
      : backgroundLayer;
    const background2d = !shownBackground
      ? []
      : geoportalBackgroundToLibreLayers(shownBackground, namedLayers, {
          shadowTerrainActive: shadowState?.enabled === true,
          standaloneMeshOnly,
        });
    const background: LibreLayer[] = [
      ...background2d,
      // the background's eye hides its models with the base map
      ...(backgroundLayer.visible ? styles3d ?? [] : []).map(
        (style, index): LibreLayer => ({
          type: "vector",
          name: `bg3d-${index}`,
          carmaLayerId: backgroundLayer.id,
          style,
          // a style's tileset reads its opacity from here, see LibreMap
          opacity: (opacity3d?.opacity ?? 1) * main3d,
          // read once when the tileset is built, so it must not follow the
          // shadow state: the runtime switches to clay by itself
          ...(option3d?.bakedLighting && {
            userStyleTransform: markBakedLightingStyle,
            userStyleTransformKey: "baked-lighting-v1",
          }),
        })
      ),
    ];
    return [
      ...background,
      ...geoportalLayersToLibreLayers(drawnLayers, {
        skip3dMeasurementSets: measurement3dDrawsSavedSets,
      }),
    ];
  }, [
    backgroundLayer,
    libre3d,
    libre3dTransition,
    selected3dByCategory,
    background3dOpacityByCategory,
    background3dMainOpacity,
    namedLayers,
    drawnLayers,
    measurement3dDrawsSavedSets,
    shadowState?.enabled,
  ]);

  const libreLayersRef = useRef(computedLibreLayers);
  return useMemo(() => {
    if (
      JSON.stringify(libreLayersRef.current) ===
      JSON.stringify(computedLibreLayers)
    ) {
      return libreLayersRef.current;
    }
    libreLayersRef.current = computedLibreLayers;
    return computedLibreLayers;
  }, [computedLibreLayers]);
};

export default useLibreLayers;
