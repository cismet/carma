import {
  useCallback,
  useEffect,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { message } from "antd";
import { legacy_createStore } from "redux";
import type maplibregl from "maplibre-gl";
import type { Geometry } from "geojson";
import { TopicMapStylingContext } from "react-cismap/contexts/TopicMapStylingContextProvider";
import { ResponsiveTopicMapContext } from "react-cismap/contexts/ResponsiveTopicMapContextProvider";
import { FeatureCollectionContext } from "react-cismap/contexts/FeatureCollectionContextProvider";
import { FeatureInfobox } from "@carma-appframeworks/portals";
import { CarmaMap } from "@carma-mapping/core";
import {
  Control,
  ControlButtonStyler,
} from "@carma-mapping/map-controls-layout";
import { CarmaMapAPIProvider } from "@carma-mapping/carma-map-api";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";
import {
  defaultTypeInference,
  LibFuzzySearch,
} from "@carma-mapping/fuzzy-search";
import { SandboxedEvalProvider } from "@carma-commons/sandbox-eval";
import versionData from "../version.json";
import { APP_CONFIG } from "../config/appConfig";
import { Menu } from "./Menu";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { FilterTitle } from "./components/FilterTitle";
import SecondaryInfoModal from "./Modal";
import BuildingModal, { BAUDENKMALE_LAYER_ID } from "./BuildingModal";
import { LeerstandForm } from "./leerstandForm/LeerstandForm";
import {
  deleteDraft,
  editDraftId,
  loadDraft,
  newDraftId,
  type DraftMeta,
  type RestoredDraft,
} from "./leerstandForm/draftStore";
import { getLeerstandActionLinks } from "./helper/infoBoxActions";
import {
  ALKIS_MERGED_SOURCE,
  BUILDING_MINZOOM,
  LEERSTAND_CLUSTER_SOURCE,
  LEERSTAND_LAYER_NAME,
  LEERSTAND_SOURCE,
  useLeerstandStyle,
} from "./hooks/useLeerstandStyle";
import { useTapMarker } from "./hooks/useTapMarker";
import { useClusterPies } from "./hooks/useClusterPies";
import { useRoofDots } from "./hooks/useRoofDots";
import { useStoredDrafts } from "./hooks/useStoredDrafts";
import {
  BACKGROUND_COLOR_3D,
  get3dLayers,
  isBackgroundSource,
  use3dView,
} from "./hooks/use3dView";
import {
  findFootprint,
  footprintMiddle,
  isLod2Hit,
  lod2BuildingId,
} from "./helper/lod2";
import {
  buildingInfoFromProperties,
  createBuildingInfoBoxControlObject,
  createDraftInfoBoxControlObject,
  createFreePointInfoBoxControlObject,
  createLeerstandInfoBoxControlObject,
  parseLeerstandProperties,
} from "./helper/leerstandHelper";
import { lngLatToUtm } from "./helper/geo";
import { fetchLocationInfo } from "./helper/locationInfo";
import { GraphQLRequestError } from "./helper/graphql";
import { loadLookups } from "./helper/lookups";
import { loadLeerstaende, loadLeerstand } from "./helper/leerstandApi";
import type { LeerstandFilter } from "./helper/filter";
import { applyFilter, DEFAULT_FILTER } from "./helper/filter";
import type {
  LeerstandFeatureCollection,
  LeerstandProperties,
  PlacedPoint,
} from "./types/leerstand";
import type { Lookups } from "./types/lookups";
import type { LngLat, NearestAddress } from "./types/location";

interface FormDialog {
  point: PlacedPoint;
  existing?: LeerstandProperties;
  draftId: string;
  restored?: RestoredDraft;
}

interface MapProps {
  jwt?: string;
  user?: string | null;
  onAuthError: () => void;
  onConnectionError: (hasError: boolean) => void;
}

/**
 * Datasheet by what was tapped: the building datasheet for a building, the
 * Leerstand datasheet for a stored point. LibreMap stamps the source layer
 * of a hit into properties.carmaInfo.
 */
const InfoModal = (props: any) => {
  const sourceLayer = props.feature?.properties?.carmaInfo?.sourceLayer;
  if (sourceLayer === "building") {
    return <BuildingModal {...props} />;
  }
  return <SecondaryInfoModal {...props} />;
};

const GLYPHS_URL = "https://tiles.cismet.de/fonts/{fontstack}/{range}.pbf";

/** the night mode only darkens raster backgrounds, the vector one has its own style */
const STADTPLAN_NIGHT_LAYERS = "stadtplan_nacht@100";

/** source layer of the Baudenkmäler points in their vector tiles */
const BAUDENKMALE_SOURCE_LAYER = "baudenkmale";

/** Baudenkmäler as vector layer, the style the geoportal uses for this entry */
const BAUDENKMALE_LAYER: LibreLayer = {
  type: "vector",
  name: "baudenkmale",
  style: "https://tiles.cismet.de/baudenkmale/style.json",
  carmaLayerId: BAUDENKMALE_LAYER_ID,
};

// What LibreMap hands to onSelectionChanged: the filtered click hits (top
// first) and the click position. Fires on empty ground too, with hit undefined.
// A gazetteer selection comes through the same callback; only that one carries
// the semanticIdentifier key (possibly undefined), a tap never does.
interface SelectionEvent {
  hits: maplibregl.MapGeoJSONFeature[];
  hit: maplibregl.MapGeoJSONFeature | undefined;
  latlng: maplibregl.LngLat;
  semanticIdentifier?: string;
}

/**
 * What the info box reads: the control object under properties.info and a
 * geometry for the zoom link. A map hit fits, and so does the point built
 * for a tap on open ground.
 */
interface InfoboxFeature {
  type: "Feature";
  geometry: Geometry;
  properties: Record<string, unknown>;
  text?: string;
}

export const Map = ({
  jwt,
  user,
  onAuthError,
  onConnectionError,
}: MapProps) => {
  const { markerSymbolSize, selectedBackground, namedMapStyle } = useContext(
    TopicMapStylingContext
  ) as {
    markerSymbolSize: number;
    selectedBackground: string;
    namedMapStyle?: string;
  };
  const { clusteringEnabled } = useContext(FeatureCollectionContext) as {
    clusteringEnabled: boolean;
  };
  const { responsiveState, gap, windowSize } = useContext(
    ResponsiveTopicMapContext
  ) as { responsiveState: string; gap: number; windowSize: { width: number } };

  const [lookups, setLookups] = useState<Lookups>();
  const [featureCollection, setFeatureCollection] =
    useState<LeerstandFeatureCollection>();
  const [selectedFeature, setSelectedFeature] = useState<InfoboxFeature>();
  const [libreMap, setLibreMap] = useState<maplibregl.Map | null>(null);
  const [dialog, setDialog] = useState<FormDialog>();
  const [discarding, setDiscarding] = useState<DraftMeta>();
  // position a capture would take its geometry from, drawn as the tap marker
  const [tapPoint, setTapPoint] = useState<LngLat>();
  const [showBaudenkmale, setShowBaudenkmale] = useState(false);
  // counts selections, so the address lookup of an earlier tap cannot
  // overwrite the info box of a later one
  const selectionSeq = useRef(0);
  const [filter, setFilter] = useState<LeerstandFilter>(DEFAULT_FILTER);
  const [mapBounds, setMapBounds] = useState<maplibregl.LngLatBounds>();

  const filtered = useMemo(
    () => featureCollection && applyFilter(featureCollection, filter, lookups),
    [featureCollection, filter, lookups]
  );

  useEffect(() => {
    if (!libreMap) return;
    const update = () => setMapBounds(libreMap.getBounds());
    update();
    libreMap.on("moveend", update);
    return () => {
      libreMap.off("moveend", update);
    };
  }, [libreMap]);

  const shownCount = useMemo(
    () =>
      mapBounds && filtered
        ? filtered.features.filter((f) =>
            mapBounds.contains(f.geometry.coordinates)
          ).length
        : 0,
    [mapBounds, filtered]
  );

  const { drafts, featureCollection: draftCollection } = useStoredDrafts(
    user ?? undefined
  );

  const { is3d, tilting, toggle3d } = use3dView(libreMap, selectedBackground);

  const style = useLeerstandStyle(
    markerSymbolSize,
    clusteringEnabled,
    is3d,
    filtered,
    draftCollection
  );
  useTapMarker(libreMap, is3d ? undefined : tapPoint);
  useRoofDots(libreMap, is3d, markerSymbolSize, tapPoint);
  useClusterPies(libreMap, LEERSTAND_CLUSTER_SOURCE);

  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof GraphQLRequestError && e.status === 401) {
        onAuthError();
        return;
      }
      console.error("[LEERSTAND]", e);
      onConnectionError(true);
    },
    [onAuthError, onConnectionError]
  );

  const reload = useCallback(async () => {
    if (!jwt) return;
    try {
      setFeatureCollection(await loadLeerstaende(jwt));
      onConnectionError(false);
    } catch (e) {
      handleError(e);
    }
  }, [jwt, handleError, onConnectionError]);

  useEffect(() => {
    if (!jwt) {
      setLookups(undefined);
      setFeatureCollection(undefined);
      setSelectedFeature(undefined);
      setTapPoint(undefined);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [loadedLookups, loadedFeatures] = await Promise.all([
          loadLookups(jwt),
          loadLeerstaende(jwt),
        ]);
        if (cancelled) return;
        setLookups(loadedLookups);
        setFeatureCollection(loadedFeatures);
        onConnectionError(false);
        console.log(
          `[LEERSTAND] ${loadedFeatures.features.length} Leerstände geladen`
        );
      } catch (e) {
        if (!cancelled) handleError(e);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jwt]);

  // The ALKIS buildings and the Leerstand points as one inline vector style,
  // the Baudenkmäler (optional) on top so the building fill does not hide them.
  // The 3D background goes below, so the points stay tappable in front of it.
  const libreLayers = useMemo<LibreLayer[]>(() => {
    const layers: LibreLayer[] = is3d ? get3dLayers(selectedBackground) : [];
    if (jwt) {
      layers.push({
        type: "vector",
        name: LEERSTAND_LAYER_NAME,
        style,
        carmaLayerId: LEERSTAND_LAYER_NAME,
      });
    }
    if (showBaudenkmale) {
      layers.push(BAUDENKMALE_LAYER);
    }
    return layers;
  }, [is3d, selectedBackground, jwt, style, showBaudenkmale]);

  // The building datasheet loads its layer through addLayerById and asks
  // whether it is on the map through a Redux-shaped store (state.mapping.layers).
  // This app has no Redux; the store only mirrors the Baudenkmäler flag.
  const addLayerById = useCallback(async (id: string) => {
    if (id === BAUDENKMALE_LAYER_ID) {
      setShowBaudenkmale(true);
    } else {
      console.warn("[LEERSTAND] addLayerById: layer not available here", id);
    }
    return undefined;
  }, []);
  const layerStateStore = useMemo(
    () =>
      legacy_createStore(() => ({
        mapping: {
          layers: showBaudenkmale ? [{ id: BAUDENKMALE_LAYER_ID }] : [],
        },
      })),
    [showBaudenkmale]
  );

  const resumeDraft = async (meta: DraftMeta) => {
    if (!jwt || !user) return;
    let current: LeerstandProperties | undefined;
    if (meta.leerstandId !== undefined) {
      const hide = message.loading("Leerstand wird geladen …", 0);
      try {
        const feature = await loadLeerstand(jwt, meta.leerstandId);
        if (!feature) {
          message.warning(
            `Leerstand ${meta.leerstandId} existiert nicht mehr. Der Entwurf kann nur noch verworfen werden.`
          );
          return;
        }
        current = feature.properties;
      } catch (e) {
        handleError(e);
        if (e instanceof GraphQLRequestError && e.status === 401) return;
      } finally {
        hide();
      }
    }
    const restored = await loadDraft(user, meta.id).catch((e) => {
      console.warn("[LEERSTAND] draft not readable", e);
      return undefined;
    });
    if (!restored) {
      message.warning("Der Entwurf ist nicht mehr lesbar und wurde entfernt.");
      void deleteDraft(user, meta.id);
      return;
    }
    const startedFrom = restored.existing;
    if (
      current &&
      startedFrom &&
      current.letzte_aenderung_zeit !== startedFrom.letzte_aenderung_zeit
    ) {
      message.warning(
        `Leerstand ${current.id} wurde seit Beginn des Entwurfs geändert. Beim Speichern gelten die Angaben aus dem Entwurf.`,
        8
      );
    }
    setSelectedFeature(undefined);
    setTapPoint(undefined);
    setDialog({
      point: restored.point,
      existing: current ?? startedFrom,
      draftId: meta.id,
      restored,
    });
  };

  const discardDraft = async (meta: DraftMeta) => {
    setDiscarding(undefined);
    if (!user) return;
    await deleteDraft(user, meta.id);
    setSelectedFeature(undefined);
  };

  const openEdit = async (id: number) => {
    if (!jwt) return;
    const draft = drafts.find((d) => d.id === editDraftId(id));
    if (draft) {
      void resumeDraft(draft);
      return;
    }
    const hide = message.loading("Leerstand wird geladen …", 0);
    try {
      const feature = await loadLeerstand(jwt, id);
      if (!feature) {
        message.warning(`Leerstand ${id} existiert nicht mehr.`);
        reload();
        return;
      }
      const lngLat = feature.geometry.coordinates;
      setDialog({
        point: { lngLat, utm: lngLatToUtm(lngLat) },
        existing: feature.properties,
        draftId: editDraftId(id),
      });
    } catch (e) {
      handleError(e);
      if (!(e instanceof GraphQLRequestError && e.status === 401)) {
        message.error(`Leerstand ${id} konnte nicht geladen werden.`);
      }
    } finally {
      hide();
    }
  };

  /** info box for a tap on open ground; the nearest address arrives later */
  const selectFreePoint = (lngLat: LngLat, currentJwt: string) => {
    const seq = selectionSeq.current;
    const utm = lngLatToUtm(lngLat);
    const show = (nearest: NearestAddress) => {
      const info = createFreePointInfoBoxControlObject(nearest, () => {
        setDialog({ point: { lngLat, utm }, draftId: newDraftId() });
      });
      setSelectedFeature({
        type: "Feature",
        geometry: { type: "Point", coordinates: lngLat },
        properties: { info },
        text: info.puretitle,
      });
    };
    show("loading");
    setTapPoint(lngLat);
    fetchLocationInfo(currentJwt, utm)
      .then((result): NearestAddress => result.address ?? "none")
      .catch((err): NearestAddress => {
        console.warn("[LEERSTAND] location info failed", err);
        return "failed";
      })
      .then((nearest) => {
        if (selectionSeq.current === seq) show(nearest);
      });
  };

  /** info box for an ALKIS building; a capture takes its geometry from lngLat */
  const selectBuilding = (
    feature: maplibregl.MapGeoJSONFeature & InfoboxFeature,
    lngLat: LngLat
  ) => {
    const building = buildingInfoFromProperties(feature.properties);
    if (!building) {
      setSelectedFeature(undefined);
      setTapPoint(undefined);
      return;
    }
    const info = createBuildingInfoBoxControlObject(building, () => {
      setDialog({
        point: { lngLat, utm: lngLatToUtm(lngLat), building },
        draftId: newDraftId(),
      });
    });
    feature.properties.info = info;
    feature.text = info.puretitle;
    // bounds from the tile attributes, so the zoom link fits the whole
    // building even where the tile clips its polygon
    feature.properties.sourceProps = { bounds: feature.properties.bounds };
    setSelectedFeature(feature);
    setTapPoint(lngLat);
  };

  const onSelectionChanged = (e: SelectionEvent) => {
    selectionSeq.current += 1;
    // Baudenkmäler points lie above the buildings; a tap on one means the
    // building (or ground) below it
    const hit = e.hits?.find(
      (h) =>
        h.sourceLayer !== BAUDENKMALE_SOURCE_LAYER &&
        !isBackgroundSource(h.source)
    );
    const feature = hit as
      | (maplibregl.MapGeoJSONFeature & InfoboxFeature)
      | undefined;
    const lngLat: LngLat = [e.latlng.lng, e.latlng.lat];
    // the merged style namespaces the source id as "<layer name>::<source>"
    const fromLeerstandSource = feature?.source.endsWith(
      `::${LEERSTAND_SOURCE}`
    );
    const draftId = fromLeerstandSource
      ? (feature?.properties.draftId as string | undefined)
      : undefined;
    const draft = draftId && drafts.find((d) => d.id === draftId);
    if (feature && draft) {
      const info = createDraftInfoBoxControlObject(
        draft,
        () => void resumeDraft(draft),
        () => setDiscarding(draft)
      );
      feature.properties.info = info;
      feature.text = info.puretitle;
      setSelectedFeature(feature);
      setTapPoint(undefined);
      return;
    }
    if (feature && fromLeerstandSource && !draftId) {
      const properties = parseLeerstandProperties(feature.properties);
      const info = createLeerstandInfoBoxControlObject(properties, () => {
        openEdit(properties.id);
      });
      feature.properties.info = info;
      feature.text = info.puretitle;
      setSelectedFeature(feature);
      // a stored point is looked at, nothing can be captured on it
      setTapPoint(undefined);
      return;
    }
    // A LoD2 building stands for its ALKIS footprint. The tap lies on the
    // ground behind the wall, so the point is taken inside the footprint.
    if (feature && isLod2Hit(feature.properties)) {
      const alkisId = lod2BuildingId(feature.properties);
      const pieces =
        alkisId && libreMap
          ? findFootprint(libreMap, ALKIS_MERGED_SOURCE, alkisId)
          : [];
      const footprint = pieces[0];
      if (footprint) {
        // the datasheet is chosen by the source layer LibreMap stamps on hits
        footprint.properties.carmaInfo = { sourceLayer: "building" };
        selectBuilding(
          footprint as maplibregl.MapGeoJSONFeature & InfoboxFeature,
          footprintMiddle(pieces)
        );
      } else {
        setSelectedFeature(undefined);
        setTapPoint(undefined);
      }
      return;
    }
    if (feature?.sourceLayer === "building") {
      selectBuilding(feature, lngLat);
      return;
    }
    // Open ground. Only a tap places a free point, a gazetteer hit on a street
    // or a Stadtteil does not; and only where the buildings are drawn, because
    // below that zoom "no building here" cannot be told.
    const isTap = !("semanticIdentifier" in e);
    if (jwt && isTap && libreMap && libreMap.getZoom() >= BUILDING_MINZOOM) {
      selectFreePoint(lngLat, jwt);
      return;
    }
    setSelectedFeature(undefined);
    setTapPoint(undefined);
  };

  const isStadtplanNight =
    selectedBackground === "stadtplan" && namedMapStyle === "night";

  return (
    <>
      <CarmaMapAPIProvider addLayerById={addLayerById} store={layerStateStore}>
        <SandboxedEvalProvider>
          <CarmaMap
            appKey={APP_CONFIG.appKey}
            mapEngine="maplibre"
            overrideGlyphs={GLYPHS_URL}
            // in 3D the 3D layers replace the 2D background; undefined keeps
            // the selected one
            backgroundLayers={
              is3d && !tilting
                ? null
                : isStadtplanNight
                ? STADTPLAN_NIGHT_LAYERS
                : undefined
            }
            backgroundColor={is3d ? BACKGROUND_COLOR_3D : undefined}
            // the mesh hides the background layer while it loads
            canvasColor={is3d ? BACKGROUND_COLOR_3D : undefined}
            libreLayers={libreLayers}
            setLibreMap={setLibreMap}
            modalMenu={
              <Menu
                showBaudenkmale={showBaudenkmale}
                onShowBaudenkmaleChange={setShowBaudenkmale}
                filter={filter}
                onFilterChange={setFilter}
                filtered={filtered}
                shownCount={shownCount}
                lookups={lookups}
              />
            }
            applicationMenuTooltipString="Einstellungen"
            gazetteerSearchComponent={
              <div style={{ marginTop: "4px" }}>
                <LibFuzzySearch
                  pixelwidth={
                    responsiveState === "normal"
                      ? "300px"
                      : windowSize.width - gap
                  }
                  placeholder="Adresse | Stadtteil | POI"
                  priorityTypes={[
                    "adressen",
                    "streets",
                    "pois",
                    "bezirke",
                    "quartiere",
                  ]}
                  typeInference={defaultTypeInference}
                />
              </div>
            }
            terrainControl={false}
            contactButtonEnabled={false}
            selectionEnabled={true}
            disableInternalSelection={true}
            gazetteerInfoOnClick={false}
            onSelectionChanged={onSelectionChanged}
            extraControls={
              <>
                <Control position="topleft" order={40}>
                  <ControlButtonStyler
                    onClick={toggle3d}
                    title={is3d ? "Zur 2D-Ansicht" : "Zur 3D-Ansicht"}
                    className="font-semibold"
                    dataTestId="toggle-3d"
                  >
                    {is3d ? "2D" : "3D"}
                  </ControlButtonStyler>
                </Control>
                <FeatureInfobox
                  collapsible={responsiveState !== "small"}
                  selectedFeature={selectedFeature}
                  versionData={versionData}
                  bigMobileIconsInsteadOfCollapsing={
                    responsiveState === "small"
                  }
                  Modal={InfoModal}
                  libreMap={libreMap ?? undefined}
                  getActionLinks={getLeerstandActionLinks}
                />
              </>
            }
          />
        </SandboxedEvalProvider>
      </CarmaMapAPIProvider>

      {jwt && <FilterTitle filter={filter} lookups={lookups} />}

      {discarding && (
        <ConfirmDialog
          title="Entwurf verwerfen?"
          text={
            discarding.kind === "edit"
              ? "Die Änderungen gehen verloren, der gespeicherte Leerstand bleibt unverändert."
              : "Fotos und Angaben dieses Entwurfs gehen verloren."
          }
          confirmLabel="Verwerfen"
          cancelLabel="Behalten"
          onConfirm={() => void discardDraft(discarding)}
          onCancel={() => setDiscarding(undefined)}
        />
      )}

      {jwt && user && dialog && lookups && (
        <LeerstandForm
          jwt={jwt}
          user={user}
          point={dialog.point}
          existing={dialog.existing}
          draftId={dialog.draftId}
          restored={dialog.restored}
          lookups={lookups}
          onCancel={(kept) => {
            setDialog(undefined);
            if (kept) {
              setSelectedFeature(undefined);
              setTapPoint(undefined);
              message.info("Als Entwurf auf diesem Gerät gespeichert.");
            }
          }}
          onSaved={(id) => {
            setDialog(undefined);
            setSelectedFeature(undefined);
            // the reload draws the red point where the tap marker was
            setTapPoint(undefined);
            message.success(
              dialog.existing
                ? `Änderungen an Leerstand ${id} gespeichert.`
                : `Leerstand ${id} gespeichert.`
            );
            reload();
          }}
        />
      )}
    </>
  );
};
