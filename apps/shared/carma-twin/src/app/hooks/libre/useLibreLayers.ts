import { useEffect, useMemo, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import type { StyleSpecification } from "maplibre-gl";

import {
  conditionRouteOf,
  isShownByCondition,
  useAddonState,
  useMeasurement3dRuntimeServices,
  useRouteNavigation,
} from "@carma-mapping/addons";
import type { LibreLayer } from "@carma-mapping/core";
import {
  markBakedLightingStyle,
  markMeshGroundStyle,
} from "@carma-mapping/engines/maplibre";

import { geoportalBackgroundToLibreLayers } from "../../components/GeoportalMap/geoportalBackgroundToLibreLayers";
import {
  geoportalLayersToLibreLayers,
  isAppOwnedLayer,
  layerIsStandaloneMesh,
  layerSemanticCover,
} from "../../components/GeoportalMap/geoportalLayersToLibreLayers";
import { cutOutOfTilesetStyle } from "../../components/GeoportalMap/cutOutOfTilesetStyle";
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
import {
  getLibre3d,
  getLibre3dHold2dBase,
  getLibre3dTransition,
  setLibre3dHold2dBase,
} from "../../store/slices/ui";
import { handover2dBaseId, handoverCoverLayer } from "./libre3dBaseHandover";
import { resolveBackground3dOpacity } from "./useBackground3dOpacity";
import { useMeshGroundStyle } from "./useMeshGroundStyle";

/** the LoD2 buildings while navigating: the route behind them stays visible */
const NAVIGATION_BUILDINGS_OPACITY = 0.5;

const lod2Option = backgroundConfig.categories
  .flatMap((category) => category.libre3d ?? [])
  .find((option) => option.semanticIdentifier === "lod2");

export const useLibreLayers = (): LibreLayer[] => {
  const dispatch = useDispatch();
  const geoportalLayers = useSelector(getLayers);
  const backgroundLayer = useSelector(getBackgroundLayer);
  const libre3d = useSelector(getLibre3d);
  const libre3dTransition = useSelector(getLibre3dTransition);
  const hold2dBase = useSelector(getLibre3dHold2dBase);
  const selected3dByCategory = useSelector(getSelected3dByCategory);
  const background3dOpacityByCategory = useSelector(
    getBackground3dOpacityByCategory
  );
  const background3dMainOpacity = useSelector(getBackground3dMainOpacity);
  const { namedLayers } = backgroundConfig;
  const [shadowState] = useAddonState("shadowSimulation");
  const navigating = useRouteNavigation()?.navigating === true;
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

  // while leaving, the 3D styles and their base map stay so the camera stays
  // free until it is flat
  const category3d =
    (libre3d || libre3dTransition) && backgroundLayer
      ? findBackgroundCategory(backgroundLayer.id)
      : undefined;
  const option3d = getLibre3dOption(
    category3d,
    selected3dByCategory[backgroundLayer.id]
  );
  // a navigation shows the LoD2 buildings in 2D too, over the 2D base map; a
  // mesh in 3D stays as it is, both would stand in the same place
  const modelsOption = option3d ?? (navigating ? lod2Option : undefined);
  const semantic3d = modelsOption?.semanticIdentifier;
  // the base map under the models stays
  const covers =
    semantic3d === undefined
      ? []
      : drawnLayers.flatMap(
          (layer) => layerSemanticCover(layer, semantic3d) ?? []
        );
  const modelsReplaced = covers.includes("all");
  // one string, so the layers are built anew only when the areas change; the
  // order of the stack does not matter
  const footprintsKey = JSON.stringify(
    [
      ...new Set(
        covers.flatMap((cover) => (cover === "all" ? [] : cover.footprint))
      ),
    ].sort()
  );
  const styles3d = modelsReplaced
    ? undefined
    : (shadowState?.enabled === true && modelsOption?.shadowStyles) ||
      modelsOption?.styles;
  // an option with a base map of its own has its ground already
  const meshGroundStyle = useMeshGroundStyle(
    modelsOption?.base ? undefined : styles3d
  );

  const computedLibreLayers = useMemo(() => {
    // the mesh decisions look at what is drawn, so a layer its condition keeps
    // off the map neither holds the base map nor takes it away
    const userLayers = drawnLayers.filter(
      (layer) => layer.visible && !isAppOwnedLayer(layer)
    );
    const standaloneMeshOnly =
      userLayers.length > 0 && userLayers.every(layerIsStandaloneMesh);
    const opacity3d = option3d
      ? resolveBackground3dOpacity(
          option3d,
          background3dOpacityByCategory[backgroundLayer.id],
          background3dMainOpacity
        )
      : undefined;
    const main3d = opacity3d?.main ?? 1;
    const toLibre = (layer: typeof backgroundLayer) =>
      geoportalBackgroundToLibreLayers(layer, namedLayers, {
        shadowTerrainActive: shadowState?.enabled === true,
        standaloneMeshOnly,
      });
    // 3D has base maps of its own, and the 2D one is never seen under the 3D
    // styles
    const base3d = option3d?.base && {
      ...toBackgroundLayer(option3d.base),
      id: backgroundLayer.id,
      opacity: (backgroundLayer.opacity ?? 1) * main3d,
      visible: backgroundLayer.visible,
    };
    // Both base maps for the switch, see libre3dBaseHandover: entering by
    // the 3D button the 2D one stays on top until the 3D one has loaded;
    // leaving, the 3D one stays on top until the camera is flat and the 2D
    // one has loaded. A reload in 3D draws only the 3D one.
    const handoverDrawn =
      !!base3d &&
      backgroundLayer.visible &&
      !standaloneMeshOnly &&
      (libre3d ? hold2dBase : true);
    const base2dInHandover = () =>
      toLibre({ ...backgroundLayer, id: handover2dBaseId(backgroundLayer.id) });
    const baseMaps: LibreLayer[] = !option3d
      ? toLibre(backgroundLayer)
      : !base3d
      ? []
      : !handoverDrawn
      ? toLibre(base3d)
      : libre3d
      ? [...toLibre(base3d), handoverCoverLayer, ...base2dInHandover()]
      : [...base2dInHandover(), handoverCoverLayer, ...toLibre(base3d)];
    const footprints = JSON.parse(footprintsKey) as string[];
    const modelTransforms = [
      ...(modelsOption?.bakedLighting
        ? [{ key: "baked-lighting-v1", apply: markBakedLightingStyle }]
        : []),
      ...(footprints.length > 0
        ? [
            {
              key: `cut-out:${footprintsKey}`,
              apply: cutOutOfTilesetStyle(footprints),
            },
          ]
        : []),
    ];
    const modelOpacity =
      (navigating && semantic3d === "lod2"
        ? NAVIGATION_BUILDINGS_OPACITY
        : opacity3d?.opacity ?? 1) * main3d;
    const background: LibreLayer[] = [
      ...baseMaps,
      ...(backgroundLayer.visible && meshGroundStyle
        ? [
            {
              type: "vector",
              name: "bg3d-ground",
              carmaLayerId: backgroundLayer.id,
              style: meshGroundStyle,
              // the first layer of the background, so the meshes read their
              // opacity here
              opacity: modelOpacity,
              userStyleTransform: markMeshGroundStyle,
              userStyleTransformKey: "mesh-ground-v1",
            } satisfies LibreLayer,
          ]
        : []),
      // the background's eye hides its models with the base map
      ...(backgroundLayer.visible ? styles3d ?? [] : []).map(
        (style, index): LibreLayer => ({
          type: "vector",
          // under a name of their own the buildings of a 2D navigation are no
          // background models to the click handler, a tap on them selects nothing
          name: option3d ? `bg3d-${index}` : `navigation-bg3d-${index}`,
          carmaLayerId: backgroundLayer.id,
          style,
          // a style's tileset reads its opacity from here, see LibreMap
          opacity: modelOpacity,
          // read once when the tileset is built, so it must not follow the
          // shadow state: the runtime switches to clay by itself
          ...(modelTransforms.length > 0 && {
            userStyleTransform: (fetched: StyleSpecification) =>
              modelTransforms.reduce(
                (result, { apply }) => apply(result),
                fetched
              ),
            userStyleTransformKey: modelTransforms
              .map(({ key }) => key)
              .join("|"),
          }),
        })
      ),
    ];
    return {
      handoverDrawn,
      layers: [
        ...background,
        ...geoportalLayersToLibreLayers(drawnLayers, {
          skip3dMeasurementSets: measurement3dDrawsSavedSets,
          on3dMap: libre3d && !option3d?.coversBase,
        }),
      ],
    };
  }, [
    backgroundLayer,
    libre3d,
    hold2dBase,
    option3d,
    modelsOption,
    semantic3d,
    navigating,
    styles3d,
    footprintsKey,
    meshGroundStyle,
    background3dOpacityByCategory,
    background3dMainOpacity,
    namedLayers,
    drawnLayers,
    measurement3dDrawsSavedSets,
    shadowState?.enabled,
  ]);

  // the 3D button asked for a switch where there is nothing to switch (no
  // 3D base map, or no base map at all): the camera need not wait for it
  const holdVoid = libre3d && hold2dBase && !computedLibreLayers.handoverDrawn;
  useEffect(() => {
    if (holdVoid) {
      dispatch(setLibre3dHold2dBase(false));
    }
  }, [holdVoid, dispatch]);

  const libreLayersRef = useRef(computedLibreLayers.layers);
  return useMemo(() => {
    const { layers } = computedLibreLayers;
    if (JSON.stringify(libreLayersRef.current) === JSON.stringify(layers)) {
      return libreLayersRef.current;
    }
    libreLayersRef.current = layers;
    return layers;
  }, [computedLibreLayers]);
};

export default useLibreLayers;
