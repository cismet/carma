import {
  useCallback,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { useDispatch, useSelector } from "react-redux";

import {
  faCircleNotch,
  faPause,
  faPlay,
  faTimes,
  faTrashCan,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Tooltip } from "antd";
import Icon from "react-cismap/commons/Icon";

import { useMapMeasurementsContext } from "@carma-commons/measurements";
import {
  flyToAnnotationIds,
  type AnnotationsRuntimeGeoJsonFeatureCollection,
  useAnnotationsRuntime,
} from "@carma-mapping/annotations/runtime";
import { useMeasurements } from "@carma-mapping/measurements";
import {
  SHADOW_TOOLS_INTERACTION_ID,
  useAddonState,
  MEASUREMENT3D_LAYER_ID,
  useMeasurement3dRuntimeServices,
} from "@carma-mapping/addons";
import { MEASUREMENT_SERVICE_NAME } from "../../helper/adhoc-feature-utils";
import { useLibreMapEnabled } from "../../hooks/useLibreMapEnabled";
import { useShadowCompletionPending } from "../../hooks/useShadowCompletionPending";
import { useLibreContext } from "@carma-mapping/contexts";

import { geoportalAnnotationModeText } from "../../config/geoportalTextConfig";

import {
  changeVisibility,
  getActiveInteractionButtonID,
  getActiveInteractionLayerID,
  getSelectedLayerIndex,
  removeLayer,
  setActiveInteractionButtonID,
  setActiveInteractionLayerID,
  setSelectedLayerIndexNoSelection,
} from "../../store/slices/mapping";
import { getUIShowLayerHideButtons } from "../../store/slices/ui";
import type { AppDispatch } from "../../store";
import { resolveGeoportalLayerButtonCloseIcon } from "../../hooks/use-geoportal-layer-button-actions";
import { MeasurementDeleteConfirmationModal } from "../annotations/MeasurementDeleteConfirmationModal";
import { MEASUREMENT_LAYER_ID } from "../../hooks/useMeasurementLayerButton";
import {
  getShadowTextureLauncherId,
  SHADOW_SIMULATION_LAYER_ID,
  SHADOW_TEXTURE_LAYER_ID,
} from "../../hooks/useShadowSimulationLayerButton";
import { formatShadowSelection } from "@carma-mapping/shadow-simulation/core";
import { AdhocModelFlyToLayerbarAction } from "./AdhocModelLayerbarControls";
import GeoportalLayerButton, {
  type GeoportalLayerButtonProps,
} from "./GeoportalLayerButton";
import {
  LayerbarActionGroup,
  type LayerbarAction,
} from "./LayerbarActionGroup";
import { getGeoportalLayerToolActionButtonClassName } from "./layer-tool-action-button-style";
import { Measurement3dLayerButton } from "./Measurement3dLayerButton";
import { LayerAddonTriggerButtons } from "./LayerAddonTriggerButtons";
import {
  normalizeAnnotationsRuntimeGeoJsonFeatureCollection,
  parseStyleObject,
  resolveAdhocFocusObjectLabel,
} from "./measurement-import-utils";

const useMeasurementLayerbarActions = (
  setShowDeleteConfirmation: (show: boolean) => void
) => {
  const { layerbar } = geoportalAnnotationModeText;
  const { shapes, clearAllShapes } = useMapMeasurementsContext();
  const isLibreMap = useLibreMapEnabled();
  const { clearAll: clearLibreMeasurements, count: libreCount } =
    useMeasurements();

  const measurementCount = isLibreMap ? libreCount : shapes.length;
  const clearMeasurements = isLibreMap
    ? clearLibreMeasurements
    : clearAllShapes;

  const actions: LayerbarAction[] = [
    {
      id: "delete-all",
      title: layerbar.leafletMeasurements.deleteAll,
      icon: <FontAwesomeIcon icon={faTrashCan} />,
      disabled: measurementCount === 0,
      onClick: (event) => {
        if (event.shiftKey) {
          clearMeasurements();
          return;
        }
        setShowDeleteConfirmation(true);
      },
    },
  ];

  return { actions, measurementCount, clearMeasurements };
};

const useSavedMeasurementLayerbarActions = ({
  layerId,
  focusObjectLabel,
}: {
  layerId: string;
  focusObjectLabel?: string | null;
}) => {
  // The saved set lives in the 3D measurement addon's runtime while the
  // MapLibre 3D view is on, in the app's runtime otherwise.
  const appRuntime = useAnnotationsRuntime();
  const measurement3dRuntime = useMeasurement3dRuntimeServices();
  const { annotationEntries, nodes, engine, setSelectedAnnotationId } =
    measurement3dRuntime ?? appRuntime;
  const {
    layerbar: { adhocModel },
  } = geoportalAnnotationModeText;

  const savedAnnotationIds = useMemo(
    () =>
      annotationEntries
        .filter(
          (annotationEntry) =>
            annotationEntry.externalCollection?.type === "saved-measurement" &&
            annotationEntry.externalCollection.id === layerId
        )
        .map((annotationEntry) => annotationEntry.id),
    [annotationEntries, layerId]
  );

  const handleFlyTo = useCallback(() => {
    setSelectedAnnotationId(savedAnnotationIds[0] ?? null);
    flyToAnnotationIds({
      annotationEntries,
      annotationIds: savedAnnotationIds,
      nodes,
      engine,
    });
  }, [
    annotationEntries,
    engine,
    nodes,
    savedAnnotationIds,
    setSelectedAnnotationId,
  ]);

  const actions: LayerbarAction[] = [
    {
      id: "focus-object",
      title: focusObjectLabel ?? adhocModel.actions.focusObject,
      icon: <Icon name="search-location" className="leading-none" />,
      disabled: savedAnnotationIds.length === 0,
      onClick: handleFlyTo,
    },
  ];

  return { actions };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const resolveSavedMeasurementAnnotationsGeoJson = (
  layer: GeoportalLayerButtonProps["layer"]
): AnnotationsRuntimeGeoJsonFeatureCollection | null => {
  const directMetadataCandidate = (layer as { metadata?: unknown }).metadata;
  if (
    isRecord(directMetadataCandidate) &&
    isRecord(directMetadataCandidate.carmaConf)
  ) {
    const annotationsGeoJson =
      normalizeAnnotationsRuntimeGeoJsonFeatureCollection(
        directMetadataCandidate.carmaConf.annotationsGeoJson
      );
    if (annotationsGeoJson) {
      return annotationsGeoJson;
    }
  }

  const styleData = parseStyleObject(
    (layer as { props?: { style?: unknown }; vectorStyle?: unknown }).props
      ?.style ?? (layer as { vectorStyle?: unknown }).vectorStyle
  );
  const styleMetadata = styleData?.metadata;
  if (isRecord(styleMetadata) && isRecord(styleMetadata.carmaConf)) {
    const annotationsGeoJson =
      normalizeAnnotationsRuntimeGeoJsonFeatureCollection(
        styleMetadata.carmaConf.annotationsGeoJson
      );
    if (annotationsGeoJson) {
      return annotationsGeoJson;
    }
  }

  const sources = styleData?.sources;
  if (!isRecord(sources)) {
    return null;
  }

  for (const source of Object.values(sources)) {
    if (isRecord(source)) {
      const annotationsGeoJson =
        normalizeAnnotationsRuntimeGeoJsonFeatureCollection(source.data);
      if (annotationsGeoJson) {
        return annotationsGeoJson;
      }
    }
  }

  return null;
};

const MeasurementLayerButton = (props: GeoportalLayerButtonProps) => {
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const { actions, measurementCount, clearMeasurements } =
    useMeasurementLayerbarActions(setShowDeleteConfirmation);

  return (
    <>
      <GeoportalLayerButton
        {...props}
        actionSlot={<LayerbarActionGroup actions={actions} />}
      />
      <MeasurementDeleteConfirmationModal
        show={showDeleteConfirmation}
        count={measurementCount}
        onConfirm={() => {
          clearMeasurements();
          setShowDeleteConfirmation(false);
        }}
        onCancel={() => setShowDeleteConfirmation(false)}
      />
    </>
  );
};

export const SHADOW_INCOMPLETE_TEXT = "Schatten werden noch vervollständigt";

/** In place of the sun while the shadow is still being completed. */
const ShadowIncompleteIcon = () => (
  <Tooltip title={SHADOW_INCOMPLETE_TEXT}>
    <span
      role="status"
      aria-label={SHADOW_INCOMPLETE_TEXT}
      className="flex items-center"
    >
      <FontAwesomeIcon
        icon={faCircleNotch}
        spin
        className="text-base"
        style={{ color: "#d97706" }}
      />
    </span>
  </Tooltip>
);

/**
 * The shadow row, the shadow texture row and a style that launches the
 * texture. A click on the row opens the layer info view like on every other
 * layer; the date and time readout opens the attached panel with the sun's
 * settings (`ADDON-UI.md`, surface 3).
 */
const ShadowSimulationLayerButton = (props: GeoportalLayerButtonProps) => {
  const dispatch = useDispatch<AppDispatch>();
  const [shadowState, setShadowState] = useAddonState("shadowSimulation");
  const [shadowDate] = useAddonState("shadowDate");
  const selectedLayerIndex = useSelector(getSelectedLayerIndex);
  const activeInteractionLayerID = useSelector(getActiveInteractionLayerID);
  const activeInteractionButtonID = useSelector(getActiveInteractionButtonID);
  const showLayerHideButtons = useSelector(getUIShowLayerHideButtons);
  const infoViewOpen = selectedLayerIndex === props.index;
  const panelOpen =
    activeInteractionLayerID === props.id &&
    activeInteractionButtonID === SHADOW_TOOLS_INTERACTION_ID;
  const { map } = useLibreContext();
  const shadowIncomplete = useShadowCompletionPending(
    map,
    !!shadowState?.enabled && !shadowState.isAnimating
  );

  const handleClose = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      if (shadowState) {
        setShadowState({
          ...shadowState,
          enabled: false,
          isAnimating: false,
        });
      }
      if (infoViewOpen) {
        dispatch(setSelectedLayerIndexNoSelection());
      }
      if (panelOpen) {
        dispatch(setActiveInteractionLayerID(null));
        dispatch(setActiveInteractionButtonID(null));
      }
      dispatch(removeLayer(props.id));
    },
    [dispatch, infoViewOpen, panelOpen, props.id, setShadowState, shadowState]
  );

  // Held Shift turns the ✕ into the eye, as on every other row. It does what
  // the eye in the info view does: the row's visibility goes first, so the
  // hidden row stays when the shadows go off (useShadowSimulationLayerButton).
  // A launching style's eye hides the style only, like in the info view.
  const switchesShadows =
    props.id === SHADOW_SIMULATION_LAYER_ID ||
    props.id === SHADOW_TEXTURE_LAYER_ID;
  const handleToggleVisibility = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      const nextVisible = !props.layer.visible;
      dispatch(changeVisibility({ id: props.id, visible: nextVisible }));
      if (switchesShadows && shadowState) {
        setShadowState({ ...shadowState, enabled: nextVisible });
      }
    },
    [
      dispatch,
      props.id,
      props.layer.visible,
      setShadowState,
      shadowState,
      switchesShadows,
    ]
  );

  return (
    <GeoportalLayerButton
      {...props}
      title={props.title}
      iconSlot={shadowIncomplete ? <ShadowIncompleteIcon /> : undefined}
      actionSlot={
        shadowState && shadowDate ? (
          <div className="flex items-center">
            <span className="mx-1.5 h-5 w-px bg-neutral-200" />
            <button
              type="button"
              id={`layerInteractionButton-${props.id}-${SHADOW_TOOLS_INTERACTION_ID}`}
              className={getGeoportalLayerToolActionButtonClassName(
                panelOpen,
                "whitespace-nowrap tabular-nums"
              )}
              title={
                panelOpen ? "Sonnenstand ausblenden" : "Sonnenstand einstellen"
              }
              aria-expanded={panelOpen}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                dispatch(
                  setActiveInteractionLayerID(panelOpen ? null : props.id)
                );
                dispatch(
                  setActiveInteractionButtonID(
                    panelOpen ? null : SHADOW_TOOLS_INTERACTION_ID
                  )
                );
              }}
            >
              {formatShadowSelection(shadowDate)}
            </button>
            <LayerbarActionGroup
              actions={[
                {
                  id: "toggle-animation",
                  title: shadowState.isAnimating
                    ? "Animation pausieren"
                    : "Animation starten",
                  icon: (
                    <FontAwesomeIcon
                      icon={shadowState.isAnimating ? faPause : faPlay}
                      className="text-amber-600"
                    />
                  ),
                  active: shadowState.isAnimating ?? false,
                  onClick: () =>
                    setShadowState({
                      ...shadowState,
                      isAnimating: !shadowState.isAnimating,
                    }),
                },
              ]}
            />
          </div>
        ) : null
      }
      closeButton={
        showLayerHideButtons
          ? {
              icon: resolveGeoportalLayerButtonCloseIcon({
                showLayerHideButtons,
                visible: props.layer.visible,
              }),
              onClick: handleToggleVisibility,
            }
          : { icon: faTimes, onClick: handleClose }
      }
      closeButtonVariant="compact"
      overflowVisible
    />
  );
};

const SavedMeasurementLayerButton = (
  props: GeoportalLayerButtonProps & {
    annotationsGeoJson: AnnotationsRuntimeGeoJsonFeatureCollection;
    focusObjectLabel?: string | null;
  }
) => {
  // Registration of the external annotation collection is owned by
  // useSavedAnnotationCollectionSync (the Cesium provider and the 3D
  // measurement addon); this button only reads the registered entries.
  const { actions } = useSavedMeasurementLayerbarActions({
    layerId: props.id,
    focusObjectLabel: props.focusObjectLabel,
  });

  return (
    <GeoportalLayerButton
      {...props}
      actionSlot={
        <>
          <LayerbarActionGroup actions={actions} />
          {props.actionSlot}
        </>
      }
    />
  );
};

const GeoportalLayerButtonSlot = (props: GeoportalLayerButtonProps) => {
  const shadowTextureLauncherId = useSelector(getShadowTextureLauncherId);

  if (props.id === MEASUREMENT_LAYER_ID) {
    return <MeasurementLayerButton {...props} />;
  }

  if (props.id === MEASUREMENT3D_LAYER_ID) {
    return <Measurement3dLayerButton {...props} />;
  }

  if (
    props.id === SHADOW_SIMULATION_LAYER_ID ||
    props.id === SHADOW_TEXTURE_LAYER_ID
  ) {
    return <ShadowSimulationLayerButton {...props} />;
  }

  // a style that launched the shadows is their row: the same sun, date, time
  // and playback as the shadow row
  if (props.id === shadowTextureLauncherId) {
    return (
      <ShadowSimulationLayerButton
        {...props}
        layer={{ ...props.layer, icon: "shadow-simulation" }}
      />
    );
  }

  const isAdhocModelLayer =
    props.layer.type === "object" && !!props.layer.props?.style;
  const layerServiceName =
    props.layer.other?.serviceName ??
    (props.layer as { serviceName?: unknown }).serviceName;
  const isSavedMeasurementLayer = layerServiceName === MEASUREMENT_SERVICE_NAME;
  const savedMeasurementAnnotationsGeoJson =
    isSavedMeasurementLayer && isAdhocModelLayer
      ? resolveSavedMeasurementAnnotationsGeoJson(props.layer)
      : null;

  if (savedMeasurementAnnotationsGeoJson) {
    return (
      <SavedMeasurementLayerButton
        {...props}
        annotationsGeoJson={savedMeasurementAnnotationsGeoJson}
        focusObjectLabel={resolveAdhocFocusObjectLabel(props.layer)}
      />
    );
  }

  return (
    <GeoportalLayerButton
      {...props}
      actionSlot={
        <>
          {isAdhocModelLayer && (
            <AdhocModelFlyToLayerbarAction layer={props.layer} />
          )}
          <LayerAddonTriggerButtons target={props.layer} />
          {props.actionSlot}
        </>
      }
    />
  );
};

export default GeoportalLayerButtonSlot;
