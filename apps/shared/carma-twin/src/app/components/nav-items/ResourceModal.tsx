import { message } from "antd";
import { useCallback, useContext, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";

import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";

import {
  useAdhocFeatureDisplay,
  useMapStyle,
} from "@carma-appframeworks/portals";
import { useMeasurement3dRuntimeServices } from "@carma-mapping/addons";
import {
  CatalogItemAvailabilityProvider,
  CatalogViewSwitchProvider,
  LayerCatalog,
} from "@carma-mapping/layers";
import type {
  CatalogViewSwitch,
  CustomCategoryDefinition,
  Item,
} from "@carma-mapping/layers";
import { carma } from "@carma-api";
import { useLibreContext } from "@carma-mapping/contexts";
import { addCustomFeatureFlags } from "../../store/slices/layers";
import {
  appendSavedLayerConfig,
  deleteSavedLayerConfig,
  getBackgroundLayer,
  getLayers,
  getLayerStack,
  getSavedLayerConfigs,
  removeLastLayer,
  updateLayer,
} from "../../store/slices/mapping";
import { getMeasurements } from "../../store/slices/measurements";
import {
  getLibre3d,
  getUIShowResourceModal,
  setShowLoginModal,
  setShowResourceModal,
} from "../../store/slices/ui";
import store from "../../store";
import { isSavedMeasurement3dItem } from "../../helper/adhoc-feature-utils";
import { withSavedMeasurementCarrierImport } from "../layers/measurement-import-utils";
import { createResourceLayerUpdater } from "./resource-layer-updater";
import { useCarmaMapAPIActions } from "@carma-mapping/carma-map-api";
import { useWorkflowAddonLaunchers } from "./workflow-addon-launchers";

const ResourceModal = () => {
  const { setCurrentStyle } = useMapStyle();

  const dispatch = useDispatch();

  const activeLayers = useSelector(getLayers);
  const layerStack = useSelector(getLayerStack);
  const backgroundLayer = useSelector(getBackgroundLayer);
  const measurements = useSelector(getMeasurements);
  const savedLayerConfigs = useSelector(getSavedLayerConfigs);
  const showResourceModal = useSelector(getUIShowResourceModal);

  const [messageApi, contextHolder] = message.useMessage();

  const { routedMapRef: routedMap } =
    useContext<typeof TopicMapContext>(TopicMapContext);
  const { map: libreMap } = useLibreContext();

  const {
    addFeature,
    setSelectedFeatureById,
    setShouldFocusSelected,
    clearFeatureCollections,
  } = useAdhocFeatureDisplay();
  const { addLayerById } = useCarmaMapAPIActions();

  // the favorites-derived subcategories are registry defaults of the lib;
  // only the genuinely app-owned measurements category is added here
  const customCategories = useMemo<CustomCategoryDefinition[]>(
    () => [
      {
        id: "measurements",
        label: "Meine Messungen",
        mainCategoryId: "objects",
        hideWhenEmpty: true,
        keepItemServiceName: true,
        source: { kind: "items", items: measurements as unknown as Item[] },
      },
    ],
    [measurements]
  );

  // a layer's `modeSwitch` drives the maplibre 3D view, as carma-api does
  const toggleFramework = useCallback(async () => {
    if (getLibre3d(store.getState())) {
      carma.mapping2D.activate();
    } else {
      carma.mapping3D.activate();
    }
  }, []);
  const getFrameworkMode = useCallback(
    () => ({ isLeaflet: !getLibre3d(store.getState()) }),
    []
  );

  // the workflow cards whose tools launch an addon instead of adding layers
  const {
    startTimeSeries,
    startFlowField,
    startVehicleAnimation,
    startFlood,
    startShadowTexture,
    startSpotHighlights,
    isWorkflowActive,
  } = useWorkflowAddonLaunchers(messageApi);

  const updateLayers = withSavedMeasurementCarrierImport(
    createResourceLayerUpdater({
      dispatch,
      activeLayers,
      layerStack,
      addFeature,
      setSelectedFeatureById,
      setShouldFocusSelected,
      clearFeatureCollections,
      toggleFramework,
      getFrameworkMode,
      routedMap,
      libreMap,
      setCurrentStyle,
      messageApi,
      addLayerById,
      startTimeSeries,
      startFlowField,
      startVehicleAnimation,
      startFlood,
      startShadowTexture,
      startSpotHighlights,
    }),
    { measurements }
  );

  // Saved 3D measurements open in the MapLibre view as well while its 3D
  // measurement can show them (a mesh is drawn).
  const measurement3dReady = useMeasurement3dRuntimeServices() !== null;
  const isCatalogItemAvailable = useCallback(
    (item: Item) => measurement3dReady && isSavedMeasurement3dItem(item),
    [measurement3dReady]
  );

  // "zur 3D-Ansicht wechseln und hinzufügen" switches the way the 3D button
  // does; the framework switcher behind the catalog's default knows only
  // Leaflet and Cesium
  const switchCatalogView = useCallback<CatalogViewSwitch>((mapMode) => {
    if (mapMode === "3d") {
      carma.mapping3D.activate();
    } else {
      carma.mapping2D.activate();
    }
  }, []);

  return (
    <CatalogViewSwitchProvider value={switchCatalogView}>
      <CatalogItemAvailabilityProvider value={isCatalogItemAvailable}>
        {contextHolder}
        <LayerCatalog
          open={showResourceModal}
          setOpen={(show) => dispatch(setShowResourceModal(show))}
          setAdditionalLayers={updateLayers}
          savedCollections={savedLayerConfigs}
          onAddCollection={(layer) => {
            dispatch(appendSavedLayerConfig(layer));
          }}
          onRemoveCollection={(layer) => {
            dispatch(deleteSavedLayerConfig(layer.id));
          }}
          activeLayers={[backgroundLayer, ...activeLayers]}
          isWorkflowActive={isWorkflowActive}
          customCategories={customCategories}
          updateActiveLayer={(layer) => {
            dispatch(updateLayer(layer));

            if (layer.layerType !== "vector" || !layer.props?.style) {
              return;
            }

            const entry = store
              .getState()
              .mapping.maplibreMaps.find((e) => e.id === layer.id);
            if (!entry?.map) {
              return;
            }

            const raw = layer.props.style;
            let updatedStyle = raw;
            if (typeof raw === "string" && raw.trim().startsWith("{")) {
              try {
                updatedStyle = JSON.parse(raw);
              } catch (err) {
                console.error("parse failed", err);
                throw err;
              }
            }
            try {
              entry.map.setStyle(updatedStyle);
            } catch (err) {
              console.error("setStyle failed", err);
              throw err;
            }
          }}
          removeLastLayer={() => {
            dispatch(removeLastLayer());
          }}
          setFeatureFlags={(flags) => {
            dispatch(addCustomFeatureFlags(flags));
          }}
          unauthorizedCallback={() => {
            dispatch(setShowLoginModal(true));
          }}
          appKey="geoportal"
        />
      </CatalogItemAvailabilityProvider>
    </CatalogViewSwitchProvider>
  );
};

export default ResourceModal;
