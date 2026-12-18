import {
  Control,
  ControlButtonStyler,
  ControlLayout,
} from "@carma-mapping/map-controls-layout";
import { useCallback, useContext, useEffect, useState } from "react";
import TopicMapComponent from "react-cismap/topicmaps/TopicMapComponent";
import {
  FullscreenControl,
  LibreMapLocateControl,
  LibrePitchingCompass,
  LibreTerrainControl,
  MapFrameworkSwitcherProvider,
  RoutedMapLocateControl,
  ZoomControl,
} from "@carma-mapping/components";
import {
  defaultTypeInference,
  LibFuzzySearch,
} from "@carma-mapping/fuzzy-search";
import { ResponsiveTopicMapContext } from "react-cismap/contexts/ResponsiveTopicMapContextProvider";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBars } from "@fortawesome/free-solid-svg-icons";
import { UIDispatchContext } from "react-cismap/contexts/UIContextProvider";
import { TopicMapStylingContext } from "react-cismap/contexts/TopicMapStylingContextProvider";
import { TAILWIND_CLASSNAMES_FULLSCREEN_FIXED } from "@carma-commons/utils";
import {
  createHashRouter,
  RouterProvider,
  useInRouterContext,
} from "react-router-dom";
import { HashStateProvider } from "@carma-providers/hash-state";
import maplibregl from "maplibre-gl";

// Import from the new maplibre engine library
import {
  LibreMap,
  LibreMapProps,
  LibreLayer,
  VectorStyle,
  RASTER_PAINT_PRESETS,
  WUPPERTAL_TERRAIN_SOURCE_ID,
  useCameraRestriction,
} from "@carma-mapping/engines/maplibre";
import type { RasterPaintOverrides } from "@carma-mapping/engines/maplibre";

export type { VectorStyle, LibreLayer };

// Canvas behind the map in night mode: the background fill of the dark
// Stadtplan (Nacht) basemap, so a gap while tiles load stays dark.
const NIGHT_CANVAS_COLOR = "#424242";

interface CarmaMapProps extends LibreMapProps {
  mapEngine?: "leaflet" | "maplibre" | "cesium";
  /**
   * Application key used to scope localStorage keys (e.g. terrain setting).
   * Without this, settings leak across apps on the same origin.
   */
  appKey?: string;
  /** Show a crosshair overlay that jumps to the last click position (debug aid for 3D selection) */
  clickCrosshairDebugMode?: boolean;
  modalMenu?: React.ReactNode;
  modalMenuControl?: boolean;
  gazetteerSearchControl?: boolean;
  gazetteerSearchComponent?: React.ReactNode;
  gazetteerSearchPlaceholder?: string;
  applicationMenuTooltipString?: string;
  locatorControl?: boolean;
  fullScreenControl?: boolean;
  zoomControls?: boolean;
  terrainControl?: boolean;
  compassControl?: boolean;
  contactButtonEnabled?: boolean;
  infoBox?: React.ReactNode;
  vectorStyles?: VectorStyle[];
  backgroundLayers?: string | null;
  /** Paint of the map where no layer draws; see LibreMap. */
  backgroundColor?: string;
  libreLayers?: LibreLayer[];
  children?: React.ReactNode;
  /** Extra <Control> siblings injected into the internal ControlLayout.
   * Auto-stack with the built-in topleft/topright/bottom columns by `order`,
   * same mechanism apps/geoportal uses in MapWrapper. */
  extraControls?: React.ReactNode;
  onProgressUpdate?: (progress: { current: number; total: number }) => void;
  embedded?: boolean;
  /** Non-interactive map: disables all controls, compass, interaction */
  miniMap?: boolean;
  /** Runtime parameters for 3D layers (e.g. radiusMix, useLoft) */
  threeRuntimeParams?: Record<string, number | string>;
  /** Ref for 3D layer performance data */
  threePerfRef?: React.MutableRefObject<
    import("@carma-mapping/engines/threejs").ThreePerfData
  >;
  /** Maximum tilt (pitch) in degrees. Defaults to 60 (MapLibre's stock cap). */
  maxPitch?: number;
}

const CarmaMapContent = (props: CarmaMapProps) => {
  const {
    mapEngine = "leaflet",
    appKey,
    miniMap = false,
    clickCrosshairDebugMode = false,
    locatorControl: locatorControlProp = true,
    fullScreenControl: fullScreenControlProp = true,
    zoomControls: zoomControlsProp = true,
    terrainControl: terrainControlProp = true,
    compassControl: compassControlProp = true,
    modalMenuControl: modalMenuControlProp = true,
    gazetteerSearchControl: gazetteerSearchControlProp = true,
    gazetteerSearchComponent,
    gazetteerSearchPlaceholder = "Stadtteil | Adresse | POI",
    modalMenu,
    backgroundLayers,
    libreLayers,
    children,
    extraControls,
    embedded = false,
  } = props;

  // Warn once if appKey is missing (settings leak across apps on the same origin)
  useState(() => {
    if (!appKey && !miniMap) {
      console.warn(
        "[CarmaMap] appKey prop is not set. localStorage settings (e.g. terrain) " +
          "will leak across all apps on this origin. Pass appKey to scope them."
      );
    }
  });

  // miniMap mode: disable all controls, compass, interaction, infobox
  const locatorControl = miniMap ? false : locatorControlProp;
  const fullScreenControl = miniMap ? false : fullScreenControlProp;
  const zoomControls = miniMap ? false : zoomControlsProp;
  const terrainControl = miniMap ? false : terrainControlProp;
  const compassControl = miniMap ? false : compassControlProp;
  const modalMenuControl = miniMap ? false : modalMenuControlProp;
  const gazetteerSearchControl = miniMap ? false : gazetteerSearchControlProp;

  const { responsiveState, gap, windowSize } = useContext<
    typeof ResponsiveTopicMapContext
  >(ResponsiveTopicMapContext);
  const { setAppMenuVisible } =
    useContext<typeof UIDispatchContext>(UIDispatchContext);
  const { selectedBackground, backgroundConfigurations, namedMapStyle } =
    useContext<typeof TopicMapStylingContext>(TopicMapStylingContext);
  const [libreMap, setLibreMap] = useState<maplibregl.Map | null>(null);

  const cameraRestricted =
    useCameraRestriction(libreMap)?.restricted ?? props.restrictCamera;
  // Crosshair debug: store geographic position so the crosshair tracks
  // correctly when terrain is toggled or camera moves
  const [crosshairLngLat, setCrosshairLngLat] = useState<{
    lng: number;
    lat: number;
  } | null>(null);
  const [crosshairScreen, setCrosshairScreen] = useState<{
    x: number;
    y: number;
  } | null>(null);
  useEffect(() => {
    if (!libreMap || !clickCrosshairDebugMode) return;
    const handler = (e: maplibregl.MapMouseEvent) => {
      setCrosshairLngLat({ lng: e.lngLat.lng, lat: e.lngLat.lat });
    };
    libreMap.on("click", handler);
    return () => {
      libreMap.off("click", handler);
    };
  }, [libreMap, clickCrosshairDebugMode]);

  // RAF loop: continuously project stored lnglat to screen coords
  // so crosshair tracks correctly during terrain toggle / camera move
  useEffect(() => {
    if (!libreMap || !crosshairLngLat || !clickCrosshairDebugMode) return;
    let rafId: number;
    const update = () => {
      const pt = libreMap.project([crosshairLngLat.lng, crosshairLngLat.lat]);
      const rect = libreMap.getCanvas().getBoundingClientRect();
      setCrosshairScreen({ x: pt.x + rect.left, y: pt.y + rect.top });
      rafId = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(rafId);
  }, [libreMap, crosshairLngLat, clickCrosshairDebugMode]);

  // Stable callback to avoid re-creating LibreMap on every render
  const handleLibreMapReady = useCallback(
    (map: maplibregl.Map) => {
      setLibreMap(map);
      props.setLibreMap?.(map);
    },
    [props.setLibreMap]
  );

  // Compute background layers - either from props or from context.
  // undefined = prop not provided, fall through to context.
  // null or "" = explicitly no background layer.
  const effectiveBackgroundLayers =
    backgroundLayers !== undefined
      ? backgroundLayers
      : backgroundConfigurations?.[selectedBackground]?.layerkey;

  // Resolve backgroundRasterPaint: explicit prop wins, otherwise derive
  // from namedMapStyle in TopicMapStylingContext (set by the menu's
  // NamedMapStyleChooser radio buttons, same mechanism as Leaflet).
  const effectiveRasterPaint: RasterPaintOverrides | undefined =
    props.backgroundRasterPaint ??
    (typeof namedMapStyle === "string" && namedMapStyle in RASTER_PAINT_PRESETS
      ? RASTER_PAINT_PRESETS[namedMapStyle as keyof typeof RASTER_PAINT_PRESETS]
      : undefined);

  // Canvas colour: dark gray in night mode, otherwise the page colour shows
  // through as before. Explicit prop wins, same as backgroundRasterPaint.
  const effectiveCanvasColor =
    props.canvasColor ??
    (namedMapStyle === "night" ? NIGHT_CANVAS_COLOR : undefined);

  return (
    <HashStateProvider>
      <MapFrameworkSwitcherProvider>
        <div
          className={
            embedded
              ? "relative flex flex-col w-full h-full"
              : TAILWIND_CLASSNAMES_FULLSCREEN_FIXED
          }
        >
          <ControlLayout ifStorybook={false}>
            {zoomControls && (
              <Control position="topleft" order={10}>
                <ZoomControl mapEngine={mapEngine} libreMap={libreMap} />
              </Control>
            )}

            {mapEngine === "maplibre" && compassControl && (
              <Control position="topleft" order={20}>
                <ControlButtonStyler
                  useDisabledStyle={false}
                  dataTestId="compass-control"
                  disabled={cameraRestricted}
                >
                  <LibrePitchingCompass map={libreMap} />
                </ControlButtonStyler>
              </Control>
            )}

            {mapEngine === "maplibre" && terrainControl && (
              <Control position="topleft" order={30}>
                <LibreTerrainControl
                  map={libreMap}
                  appKey={appKey}
                  source={WUPPERTAL_TERRAIN_SOURCE_ID}
                />
              </Control>
            )}

            {fullScreenControl && (
              <Control position="topleft" order={50}>
                <FullscreenControl />
              </Control>
            )}

            {locatorControl && mapEngine === "leaflet" && (
              <Control position="topleft" order={60}>
                <RoutedMapLocateControl
                  tourRefLabels={null}
                  disabled={false}
                  nativeTooltip={true}
                />
              </Control>
            )}

            {locatorControl && mapEngine === "maplibre" && (
              <Control position="topleft" order={60}>
                <LibreMapLocateControl nativeTooltip={true} />
              </Control>
            )}

            {props.modalMenu && modalMenuControl && (
              <Control position="topright" order={10}>
                <ControlButtonStyler
                  id="cmdShowModalApplicationMenu"
                  useDisabledStyle={false}
                  title={props.applicationMenuTooltipString}
                  onClick={() => {
                    setAppMenuVisible(true);
                  }}
                >
                  <FontAwesomeIcon icon={faBars} className="text-base" />
                </ControlButtonStyler>
              </Control>
            )}

            {gazetteerSearchControl && (
              <Control position="bottomleft" order={10}>
                {gazetteerSearchComponent ? (
                  gazetteerSearchComponent
                ) : (
                  <div style={{ marginTop: "4px" }}>
                    <LibFuzzySearch
                      pixelwidth={
                        responsiveState === "normal"
                          ? "300px"
                          : windowSize.width - gap
                      }
                      placeholder={gazetteerSearchPlaceholder}
                      priorityTypes={[
                        "bezirke",
                        "quartiere",
                        "adressen",
                        "pois",
                        "poisAlternativeNames",
                        "streets",
                        "schulen",
                        "kitas",
                      ]}
                      typeInference={defaultTypeInference}
                    />
                  </div>
                )}
              </Control>
            )}

            {extraControls}

            {mapEngine === "leaflet" && (
              <TopicMapComponent
                {...props}
                locatorControl={false}
                fullScreenControl={false}
                zoomControls={false}
                gazetteerSearchControl={false}
              >
                {children}
              </TopicMapComponent>
            )}
            {mapEngine === "maplibre" && (
              <LibreMap
                backgroundLayers={effectiveBackgroundLayers}
                setLibreMap={handleLibreMapReady}
                layers={libreLayers}
                layerMode={props.layerMode}
                onProgressUpdate={props.onProgressUpdate}
                filterFunction={props.filterFunction}
                geoJsonFeatureFilter={props.geoJsonFeatureFilter}
                useRouting={miniMap ? false : props.useRouting}
                onFeatureSelect={miniMap ? undefined : props.onFeatureSelect}
                onSelectionChanged={
                  miniMap ? undefined : props.onSelectionChanged
                }
                overrideGlyphs={props.overrideGlyphs}
                markerSymbolSize={props.markerSymbolSize}
                selectionEnabled={miniMap ? false : props.selectionEnabled}
                preserveDrawingBuffer={props.preserveDrawingBuffer}
                maxCanvasSize={props.maxCanvasSize}
                deferInitialStyle={props.deferInitialStyle}
                backgroundColor={props.backgroundColor}
                canvasColor={effectiveCanvasColor}
                interactive={miniMap ? false : props.interactive}
                debugLog={props.debugLog}
                logErrors={props.logErrors}
                exposeMapToWindow={props.exposeMapToWindow}
                bootMapHintKey={miniMap ? undefined : props.bootMapHintKey}
                hashWriteEnabled={miniMap ? false : props.hashWriteEnabled}
                hashKeepLaunchFlag3d={props.hashKeepLaunchFlag3d}
                refreshExpiredTiles={props.refreshExpiredTiles}
                selectFromHits={miniMap ? undefined : props.selectFromHits}
                overrideSelectedFeature={
                  miniMap ? undefined : props.overrideSelectedFeature
                }
                gazetteerInfoOnClick={
                  miniMap ? false : props.gazetteerInfoOnClick
                }
                zoomOnSelectedFeatureClick={
                  miniMap ? false : props.zoomOnSelectedFeatureClick
                }
                disableInternalSelection={
                  miniMap ? false : props.disableInternalSelection
                }
                backgroundRasterPaint={effectiveRasterPaint}
                threeRuntimeParams={props.threeRuntimeParams}
                tilesDiagnosticsEnabled={props.tilesDiagnosticsEnabled}
                tilesetColorCorrections={props.tilesetColorCorrections}
                threePerfRef={props.threePerfRef}
                maxPitch={props.maxPitch}
                minZoom={props.minZoom}
                maxZoom={props.maxZoom}
                restrictCamera={props.restrictCamera}
                forceRestrictCamera={props.forceRestrictCamera}
              />
            )}
            {modalMenu}
          </ControlLayout>

          {clickCrosshairDebugMode && crosshairScreen && (
            <>
              {/* Red crosshair: actual click position (terrain-aware) */}
              <div
                style={{
                  position: "fixed",
                  left: `${crosshairScreen.x}px`,
                  top: 0,
                  width: 1,
                  height: "100vh",
                  background: "rgba(255,0,0,0.6)",
                  pointerEvents: "none",
                  zIndex: 999999,
                }}
              />
              <div
                style={{
                  position: "fixed",
                  left: 0,
                  top: `${crosshairScreen.y}px`,
                  height: 1,
                  width: "100vw",
                  background: "rgba(255,0,0,0.6)",
                  pointerEvents: "none",
                  zIndex: 999999,
                }}
              />
            </>
          )}
        </div>
      </MapFrameworkSwitcherProvider>
    </HashStateProvider>
  );
};

export const CarmaMap = (props: CarmaMapProps) => {
  const isInRouterContext = useInRouterContext();

  // If already inside a router, render content directly
  if (isInRouterContext) {
    return <CarmaMapContent {...props} />;
  }

  // Otherwise, create our own router
  return (
    <RouterProvider
      router={createHashRouter([
        {
          element: <CarmaMapContent {...props} />,
          path: "*",
        },
      ])}
    />
  );
};

export default CarmaMap;
