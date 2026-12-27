import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import localforage from "localforage";
import type maplibregl from "maplibre-gl";
import { useImmer } from "use-immer";
import { TopicMapContext } from "react-cismap/contexts/TopicMapContextProvider";
import { UIDispatchContext } from "react-cismap/contexts/UIContextProvider";

import { getHashParams, updateHashHistoryState } from "@carma-commons/utils";
import { RunoffWaterTuningPanel } from "@carma-mapping/addons";
import { AddonProvider } from "@carma-mapping/contexts";
import { CarmaMap } from "@carma-mapping/core";
import {
  type LibreLayer,
  type LibreMapProps,
} from "@carma-mapping/engines/maplibre";
import { Control } from "@carma-mapping/map-controls-layout";

import { ControlInfoBox } from "./components/ControlInfoBox";
import { useEnvirometrics3d } from "./envirometrics-3d";
import { FeatureInfoControls } from "./components/FeatureInfoControls";
import { starkregenConstants, type DisplayMode } from "./constants";
import { EnviroMetricMapContextProvider } from "./EnviroMetricMapContextProvider";
import { getFeatureInfoRequest, webMercatorToLngLat } from "./feature-info";
import { isFlowAnimationWanted, useFlowAnimation } from "./flow-animation";
import { getModelLayers } from "./model-layers";
import { getQueryCellLayer } from "./query-cell-layer";
import {
  useRunoffWater,
  type RunoffWater3dOptions,
} from "./runoff-water/use-runoff-water";
import {
  EnvirometricsTimeSeries,
  TimeSeriesModeLink,
  TimeSeriesModeSwitcher,
} from "./time-series";
// the stylesheets the old EnviroMetricMap brought along; the info box (react-
// bootstrap badges, react-cismap wells) and the gazetteer depend on them
import "bootstrap/dist/css/bootstrap.min.css";
import "leaflet/dist/leaflet.css";
import "react-bootstrap-typeahead/css/Typeahead.css";
import "react-cismap/topicMaps.css";
import type {
  CustomFeatureInfoUIs,
  EnvirometricsConfig,
  EnvirometricsControlState,
  EnvirometricsSetters,
} from "./types";

/** the state the old map kept across reloads, under `@<appKey>.starkregen.<prop>` */
const PERSISTED_PROPS = [
  "displayMode",
  "selectedSimulation",
  "backgroundLayer",
  "selectedBackground",
  "animationEnabled",
  "valueMode",
  "featureInfoModeActivated",
] as const;

const HASH_KEY_BACKGROUND = "bg";
const HASH_KEY_SIMULATION = "selectedSimulation";

const INFO_BOX_PIXEL_WIDTH = 370;

/** the hash route, e.g. "/" or "/fliessgeschwindigkeiten" */
const getRoutedPath = () => window.location.hash.slice(1).split("?")[0] || "/";

const getDisplayModeFromRoute = (): DisplayMode =>
  getRoutedPath() === "/fliessgeschwindigkeiten"
    ? starkregenConstants.SHOW_VELOCITY
    : starkregenConstants.SHOW_HEIGHTS;

const readHashIndex = (key: string): number | undefined => {
  const value = getHashParams()[key];
  if (value === undefined || value === "") return undefined;
  const index = parseInt(value, 10);
  return Number.isFinite(index) ? index : undefined;
};

/** bg and selectedSimulation of the url, which win over stored values */
const readHashState = (): Partial<EnvirometricsControlState> => {
  const state: Partial<EnvirometricsControlState> = {};
  const background = readHashIndex(HASH_KEY_BACKGROUND);
  if (background !== undefined) state.selectedBackground = background;
  const simulation = readHashIndex(HASH_KEY_SIMULATION);
  if (simulation !== undefined) state.selectedSimulation = simulation;
  return state;
};

const writeHashIndex = (key: string, index: number) => {
  if (readHashIndex(key) === index) return;
  updateHashHistoryState({ [key]: String(index) }, getRoutedPath(), {
    label: `envirometrics:${key}`,
    replace: true,
  });
};

/** mounting the three.js layer manager is the opt-in for the 3D styles */
const THREE_RUNTIME_PARAMS = {};

/** MapLibre counts zoom in 512 px tiles, the configs in Leaflet's 256 px tiles */
const libreZoomAs256 = (zoom: number) => zoom + 1;

export type EnvirometricsMapProps = {
  config: EnvirometricsConfig;
  initialState?: Partial<EnvirometricsControlState>;
  appMenu?: ReactNode;
  applicationMenuTooltipString?: string;
  /** [lat, lng] */
  homeCenter?: [number, number];
  /** Leaflet zoom (256 px tiles) */
  homeZoom?: number;
  /** Leaflet zoom (256 px tiles) */
  minZoom?: number;
  modeSwitcherTitle?: string;
  documentTitle?: string;
  customFeatureInfoUIs?: CustomFeatureInfoUIs;
  children?: ReactNode;
  customInfoBoxToggleState?: boolean;
  customInfoBoxToggleStateSetter?: (enabled: boolean) => void;
  customInfoBoxDerivedToggleState?: (
    toggleState: boolean | undefined,
    state: EnvirometricsControlState
  ) => boolean | undefined;
  customInfoBoxDerivedToggleClickable?: (
    state: EnvirometricsControlState
  ) => boolean;
  zoomControls?: boolean;
  locatorControl?: boolean;
  fullScreenControl?: boolean;
  hamburgerMenu?: boolean;
  /** the gazetteer of CarmaMap; an app with its own passes false */
  gazetteerSearchControl?: boolean;
  gazetteerSearchComponent?: ReactNode;
  gazetteerSearchPlaceholder?: string;
  /**
   * Accepted for compatibility with the old map, not drawn (yet): the
   * gazetteer data (CarmaMap's gazetteer reads it from the context), the
   * contact button and the attribution.
   */
  gazData?: unknown[];
  emailaddress?: string;
  contactButtonEnabled?: boolean;
  attributionControl?: boolean;
  /** the Leaflet container of the old map; ignored, this map is MapLibre */
  mapContainer?: unknown;
  /** the localforage namespace; defaults to the TopicMapContext's appKey */
  appKey?: string;
  /** layers the app adds over the model layers, e.g. a hazard layer of its own */
  additionalLibreLayers?: (
    state: EnvirometricsControlState,
    options: { is3d: boolean }
  ) => LibreLayer[];
  setLibreMap?: (map: maplibregl.Map | null) => void;
  /**
   * What the 3D view draws in place of the 2D background (base map, LoD2,
   * mesh), bottom first. With it and an `Envirometrics3dProvider` above, the
   * map has a 3D view.
   */
  libre3dLayers?: (state: EnvirometricsControlState) => LibreLayer[];
  /** colour corrections of 3D tilesets, by tileset url */
  tilesetColorCorrections?: LibreMapProps["tilesetColorCorrections"];
  /**
   * Whether the model (depth or velocity WMS, direction arrows, particles)
   * stays on in 3D, laid on the terrain. Default false: the app shows the
   * model its own way in 3D (the floodingmap: water surface and gauge).
   */
  modelLayersIn3d?: boolean;
  /**
   * The moving runoff water in 3D (`runoff-water/`): in the 3D views the
   * app names, with max values shown and the animation switched on, it takes
   * the particles' place. Left out: particles everywhere, as before.
   */
  runoffWater3d?: RunoffWater3dOptions;
  /** passed through to CarmaMap's LibreMap: backgroundColor, minZoom, maxZoom */
  libreMapProps?: Pick<Partial<LibreMapProps>, "backgroundColor" | "maxZoom">;
};

/**
 * The map of an envirometrics app (heavy rain and flood hazard maps) on
 * CarmaMap with the MapLibre engine. Takes the props of the old Leaflet
 * `EnviroMetricMap` of `@cismet-dev/react-cismap-envirometrics-maps` and
 * gives its children the same contexts.
 *
 * The 3D view (see `Envirometrics3dProvider`) behaves as in geoportal 1.5.
 * The flow animation is cage's particle layer (`useFlowAnimation`).
 * The course in time runs on the `TimeSlider` addon (`time-series.tsx`).
 */
export const EnvirometricsMap = ({
  config,
  initialState,
  appMenu,
  applicationMenuTooltipString,
  homeCenter,
  homeZoom,
  minZoom,
  modeSwitcherTitle,
  documentTitle,
  customFeatureInfoUIs,
  children,
  customInfoBoxToggleState,
  customInfoBoxToggleStateSetter,
  customInfoBoxDerivedToggleState = (toggleState) => toggleState,
  customInfoBoxDerivedToggleClickable = () => true,
  zoomControls = true,
  locatorControl = true,
  fullScreenControl = true,
  hamburgerMenu = true,
  gazetteerSearchControl = true,
  gazetteerSearchComponent,
  gazetteerSearchPlaceholder,
  appKey: appKeyProp,
  additionalLibreLayers,
  setLibreMap,
  libre3dLayers,
  tilesetColorCorrections,
  modelLayersIn3d = false,
  runoffWater3d,
  libreMapProps,
}: EnvirometricsMapProps) => {
  const { appKey: contextAppKey } =
    useContext<typeof TopicMapContext>(TopicMapContext) ?? {};
  const appKey: string = appKeyProp ?? contextAppKey ?? "envirometrics";
  const { setAppMenuVisible, setAppMenuActiveMenuSection } =
    useContext<typeof UIDispatchContext>(UIDispatchContext) ?? {};

  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const view3d = useEnvirometrics3d();
  const has3dView = Boolean(view3d && libre3dLayers);
  const is3d = has3dView && Boolean(view3d?.is3d);
  const transition3d = has3dView && Boolean(view3d?.transition);
  const set3dMap = view3d?.setMap;

  const [state, dispatch] = useImmer<EnvirometricsControlState>(() => ({
    valueMode: starkregenConstants.SHOW_MAXVALUES,
    displayMode: getDisplayModeFromRoute(),
    selectedSimulation: 0,
    selectedBackground: 0,
    featureInfoModeActivated: false,
    customInfoBoxToggleState,
    ...initialState,
    ...readHashState(),
  }));
  const stateRef = useRef(state);
  stateRef.current = state;
  const configRef = useRef(config);
  configRef.current = config;

  const setX = useMemo<EnvirometricsSetters>(() => {
    const set =
      <K extends keyof EnvirometricsControlState>(prop: K) =>
      (value: EnvirometricsControlState[K]) => {
        dispatch((draft) => {
          draft[prop] = value as never;
        });
        if ((PERSISTED_PROPS as readonly string[]).includes(prop as string)) {
          void localforage.setItem(
            `@${appKey}.starkregen.${String(prop)}`,
            value
          );
        }
      };
    const setters: EnvirometricsSetters = {
      setAnimationEnabled: set("animationEnabled"),
      setBackgroundIndex: set("selectedBackground"),
      setAdditionalLayers: set("additionalLayers"),
      setSelectedSimulation: set("selectedSimulation"),
      setDisplayMode: set("displayMode"),
      setValueMode: set("valueMode"),
      setCurrentFeatureInfoValue: set("currentFeatureInfoValue"),
      setCurrentFeatureInfoPosition: set("currentFeatureInfoPosition"),
      setFeatureInfoModeActivation: set("featureInfoModeActivated"),
      setCurrentFeatureInfoSelectedSimulation: set(
        "currentFeatureInfoSelectedSimulation"
      ),
      setCurrentFeatureInfoSelectedDisplayMode: set(
        "currentFeatureInfoSelectedDisplayMode"
      ),
      setCurrentFeatureInfoSelectedValueMode: set(
        "currentFeatureInfoSelectedValueMode"
      ),
      setCustomInfoBoxToggleState: set("customInfoBoxToggleState"),
      executeFeatureInfoRequest: (latlng) =>
        getFeatureInfoRequest(
          latlng,
          stateRef.current,
          setters,
          configRef.current
        ),
    };
    return setters;
  }, [appKey, dispatch]);

  // startup: the stored state, then the url over it
  useEffect(() => {
    if (documentTitle) document.title = documentTitle;
    let cancelled = false;
    const fromUrl = readHashState();
    void Promise.all(
      PERSISTED_PROPS.map(async (prop) => {
        const value = await localforage.getItem(
          `@${appKey}.starkregen.${prop}`
        );
        return [prop, value] as const;
      })
    ).then((entries) => {
      if (cancelled) return;
      dispatch((draft) => {
        for (const [prop, value] of entries) {
          if (value === null || value === undefined) continue;
          if (prop in fromUrl) continue;
          // the route decides the display mode, as in the old map
          if (prop === "displayMode") continue;
          draft[prop] = value as never;
        }
      });
    });
    return () => {
      cancelled = true;
    };
    // once, at startup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a link (title bar, browser history) changes the route or the url's bg
  useEffect(() => {
    const onHashChange = () => {
      const fromUrl = readHashState();
      const displayMode = getDisplayModeFromRoute();
      dispatch((draft) => {
        Object.assign(draft, fromUrl);
        draft.displayMode = displayMode;
      });
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [dispatch]);

  // the url follows the chosen background and scenario
  useEffect(() => {
    writeHashIndex(HASH_KEY_BACKGROUND, state.selectedBackground);
  }, [state.selectedBackground]);
  useEffect(() => {
    writeHashIndex(HASH_KEY_SIMULATION, state.selectedSimulation);
  }, [state.selectedSimulation]);

  // the app owns the toggle (e.g. HW-Schutz) and hands it in
  useEffect(() => {
    setX.setCustomInfoBoxToggleState(customInfoBoxToggleState);
  }, [customInfoBoxToggleState, setX]);

  // a new scenario, mode or toggle asks again at the queried point
  const queryInputs = [
    state.selectedSimulation,
    state.displayMode,
    state.valueMode,
    state.customInfoBoxToggleState,
  ];
  const previousQueryInputsRef = useRef(queryInputs);
  useEffect(() => {
    const changed = queryInputs.some(
      (value, i) => value !== previousQueryInputsRef.current[i]
    );
    previousQueryInputsRef.current = queryInputs;
    if (changed && stateRef.current.featureInfoModeActivated) {
      getFeatureInfoRequest(
        undefined,
        stateRef.current,
        setX,
        configRef.current,
        true
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, queryInputs);

  // a scenario index the config does not have falls back to the first
  useEffect(() => {
    if (state.selectedSimulation > config.simulations.length - 1) {
      setX.setSelectedSimulation(0);
    }
  }, [state.selectedSimulation, config.simulations.length, setX]);

  const handleLibreMap = useCallback(
    (instance: maplibregl.Map | null) => {
      setMap(instance);
      setLibreMap?.(instance);
      set3dMap?.(instance);
    },
    [setLibreMap, set3dMap]
  );
  useEffect(
    () => () => {
      setLibreMap?.(null);
      set3dMap?.(null);
    },
    [setLibreMap, set3dMap]
  );

  // clicks in query mode ask the model; too far out, the map zooms in first
  useEffect(() => {
    if (!map) return;
    const onClick = (event: maplibregl.MapMouseEvent) => {
      const current = stateRef.current;
      if (!current.featureInfoModeActivated) return;
      const minFeatureInfoZoom = configRef.current.minFeatureInfoZoom;
      if (
        minFeatureInfoZoom !== undefined &&
        libreZoomAs256(map.getZoom()) < minFeatureInfoZoom
      ) {
        map.easeTo({ center: event.lngLat, zoom: minFeatureInfoZoom - 1 });
      }
      getFeatureInfoRequest(
        { lat: event.lngLat.lat, lng: event.lngLat.lng },
        current,
        setX,
        configRef.current
      );
    };
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [map, setX]);

  // the query point left the view: the old map dropped the query then. Not
  // in 3D, where the gauge stands in the scene and turning away from it and
  // back should find it again
  const is3dRef = useRef(is3d);
  is3dRef.current = is3d;
  useEffect(() => {
    if (!map) return;
    const onMoveEnd = () => {
      if (is3dRef.current) return;
      const position = stateRef.current.currentFeatureInfoPosition;
      if (!position) return;
      const [lng, lat] = webMercatorToLngLat(position[0], position[1]);
      if (!map.getBounds().contains([lng, lat])) {
        setX.setCurrentFeatureInfoValue(undefined);
        setX.setCurrentFeatureInfoPosition(undefined);
      }
    };
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("moveend", onMoveEnd);
    };
  }, [map, setX]);

  // the direction arrows depend on the zoom; whole Leaflet zoom steps are
  // enough, the old map compared its integer zoom
  const [zoom256, setZoom256] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!map) return;
    const update = () => setZoom256(Math.floor(libreZoomAs256(map.getZoom())));
    update();
    map.on("zoomend", update);
    return () => {
      map.off("zoomend", update);
    };
  }, [map]);

  const runoffWaterWanted =
    is3d &&
    Boolean(runoffWater3d?.when(state)) &&
    isFlowAnimationWanted(state);
  const runoffWater = useRunoffWater(map, config, state, runoffWaterWanted);
  // without cage there is no water, and the particles stay on in 3D
  const runoffWaterActive = runoffWaterWanted && runoffWater.available;

  const { available: flowAnimationAvailable } = useFlowAnimation(
    map,
    config,
    state,
    (is3d && !modelLayersIn3d) || runoffWaterActive
  );
  const animationRunning =
    flowAnimationAvailable && isFlowAnimationWanted(state);

  useEffect(() => {
    if (!map) return;
    map.getCanvas().style.cursor = state.featureInfoModeActivated
      ? "crosshair"
      : "";
  }, [map, state.featureInfoModeActivated]);

  const background =
    config.backgrounds[state.selectedBackground] ?? config.backgrounds[0];

  // as in geoportal 1.5: entering or leaving, the 3D layers lie on the 2D
  // background so the map never goes blank; in 3D they replace it. A 3D link
  // enters without the 2D background: there is nothing on screen to keep
  const show3dLayers = is3d || transition3d;
  const keep2dBackground = !is3d || (transition3d && !view3d?.enteringFromLink);

  // the query cell is 2D only, and so are the model layers unless the app
  // keeps them in 3D; otherwise the app shows the model its own way in 3D
  // (in the floodingmap: the water surface and the gauge)
  const layers = useMemo(() => {
    const result: LibreLayer[] = [
      ...(show3dLayers ? libre3dLayers?.(state) ?? [] : []),
      ...(is3d && !modelLayersIn3d
        ? []
        : getModelLayers(
            config,
            state,
            zoom256 === undefined ? undefined : { zoom256, animationRunning }
          )),
    ];
    result.push(...(additionalLibreLayers?.(state, { is3d }) ?? []));
    const queryCell = is3d ? undefined : getQueryCellLayer(config, state);
    if (queryCell) result.push(queryCell);
    return result;
  }, [
    config,
    state,
    additionalLibreLayers,
    libre3dLayers,
    show3dLayers,
    is3d,
    modelLayersIn3d,
    zoom256,
    animationRunning,
  ]);

  const showModalMenu = useCallback(
    (section: string) => {
      setAppMenuVisible?.(true);
      setAppMenuActiveMenuSection?.(section);
    },
    [setAppMenuVisible, setAppMenuActiveMenuSection]
  );

  const setBackgroundIndex = useCallback(
    (index: number) => setX.setBackgroundIndex(index),
    [setX]
  );

  const legendObject =
    state.displayMode === starkregenConstants.SHOW_HEIGHTS
      ? config.heightsLegend
      : config.velocityLegend ?? [];

  const possibleModes = config.possibleModes ?? [
    starkregenConstants.SHOW_HEIGHTS,
    starkregenConstants.SHOW_VELOCITY,
  ];

  // the home view of the old props, when the url brings none
  const homeView = useRef({ homeCenter, homeZoom });
  useEffect(() => {
    const { homeCenter: center, homeZoom: zoom } = homeView.current;
    if (!map || !center || zoom === undefined) return;
    if (getHashParams()["lat"] !== undefined) return;
    map.jumpTo({ center: [center[1], center[0]], zoom: zoom - 1 });
  }, [map]);

  const extraControls = (
    <>
      <ControlInfoBox
        key={"InfoBox" + state.selectedSimulation}
        pixelwidth={INFO_BOX_PIXEL_WIDTH}
        order={config.columnOrder}
        animationSwitch={config.animationSwitch ?? true}
        animationEnabled={
          state.valueMode === starkregenConstants.SHOW_MAXVALUES &&
          Boolean(state.animationEnabled)
        }
        setAnimationEnabled={setX.setAnimationEnabled}
        toggleSwitch={config.toggleSwitch}
        toggleTitle={config.toggleTitle}
        simulationTitle={config.simulationTitle}
        toggleEnabled={customInfoBoxDerivedToggleState(
          customInfoBoxToggleState,
          state
        )}
        toggleClickable={customInfoBoxDerivedToggleClickable(state)}
        setToggleEnabled={customInfoBoxToggleStateSetter}
        toggleEnabledTooltip={config.toggleEnabledTooltip}
        toggleDisabledTooltip={config.toggleDisabledTooltip}
        toggleEnabledText={config.toggleEnabledText}
        toggleDisabledText={config.toggleDisabledText}
        selectedSimulation={state.selectedSimulation}
        simulations={config.simulations}
        setSelectedSimulation={setX.setSelectedSimulation}
        legendObject={legendObject}
        backgrounds={config.backgrounds}
        selectedBackgroundIndex={state.selectedBackground}
        setBackgroundIndex={setBackgroundIndex}
        additionalLayers={state.additionalLayers}
        setAdditionalLayers={setX.setAdditionalLayers}
        showModalMenu={showModalMenu}
      />
      {!config.hideMeasurements && (
        <Control position="bottomright" order={9}>
          <FeatureInfoControls
            state={state}
            config={config}
            setFeatureInfoModeActivation={setX.setFeatureInfoModeActivation}
            showModalMenu={showModalMenu}
            customFeatureInfoUIs={customFeatureInfoUIs}
          />
        </Control>
      )}
      {children}
    </>
  );

  return (
    // the time series' slider, chart and map layer share the addon state
    <AddonProvider>
      <EnviroMetricMapContextProvider controlState={state} {...setX}>
        <CarmaMap
          mapEngine="maplibre"
          appKey={appKey}
          backgroundLayers={
            keep2dBackground ? background?.layerkey ?? null : null
          }
          libreLayers={layers}
          setLibreMap={handleLibreMap}
          zoomControls={zoomControls}
          fullScreenControl={fullScreenControl}
          locatorControl={locatorControl}
          terrainControl={false}
          compassControl={false}
          modalMenu={appMenu}
          modalMenuControl={Boolean(appMenu) && hamburgerMenu}
          applicationMenuTooltipString={applicationMenuTooltipString}
          gazetteerSearchControl={gazetteerSearchControl}
          gazetteerSearchComponent={gazetteerSearchComponent}
          {...(gazetteerSearchPlaceholder !== undefined
            ? { gazetteerSearchPlaceholder }
            : {})}
          selectionEnabled={false}
          disableInternalSelection={true}
          gazetteerInfoOnClick={false}
          // north-up and flat, as the Leaflet map was; the 3D view frees it.
          // The map takes the tilt and heading of a link only when it is built,
          // under this limit: a 3D link must find it free and at the 3D limit,
          // or it opens flat and the 3D enter tilts it to the default
          restrictCamera={!is3d}
          {...(is3d && view3d ? { maxPitch: view3d.maxPitch } : {})}
          {...(has3dView
            ? {
                threeRuntimeParams: THREE_RUNTIME_PARAMS,
                hashKeepLaunchFlag3d: is3d,
              }
            : {})}
          {...(tilesetColorCorrections ? { tilesetColorCorrections } : {})}
          {...(minZoom !== undefined ? { minZoom: minZoom - 1 } : {})}
          {...libreMapProps}
          extraControls={extraControls}
        />
        <TimeSeriesModeSwitcher
          titleString={modeSwitcherTitle}
          displayMode={state.displayMode}
          possibleModes={possibleModes}
          valueMode={state.valueMode}
          additionalControlsToggle={
            config.timeSeriesAvailable ? (
              <TimeSeriesModeLink
                state={state}
                setValueMode={setX.setValueMode}
              />
            ) : undefined
          }
        />
        {/* in 3D only where the model layers show as well */}
        <EnvirometricsTimeSeries
          map={map}
          config={config}
          state={state}
          enabled={!(is3d && !modelLayersIn3d)}
        />
        {runoffWater3d?.debug && runoffWater.running && RunoffWaterTuningPanel && (
          <RunoffWaterTuningPanel
            control={runoffWater}
            languageStorageKey={`@${appKey}.runoffWater.panelLanguage`}
          />
        )}
      </EnviroMetricMapContextProvider>
    </AddonProvider>
  );
};

export default EnvirometricsMap;
