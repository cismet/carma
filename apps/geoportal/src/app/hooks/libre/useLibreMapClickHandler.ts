import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import maplibregl from "maplibre-gl";
import bbox from "@turf/bbox";
import booleanIntersects from "@turf/boolean-intersects";
import centroid from "@turf/centroid";
import distance from "@turf/distance";
import { feature as turfFeature, point } from "@turf/helpers";

import { useMapSelection } from "@carma-mapping/contexts";
import {
  getCarmaConf,
  isHiddenByOpacity,
  resolvePropertyTarget,
  slugifyUrl,
} from "@carma-mapping/engines/maplibre";
import {
  buildVectorStyleItem,
  loadVectorStyle,
  styleUrlTitle,
  type Layer,
} from "@carma-mapping/layers";
import { parseToMapLayer } from "@carma-mapping/utils";
import { utils } from "@carma-appframeworks/portals";

import {
  findBackgroundCategory,
  getLibre3dOption,
} from "../../config/backgroundConfig";
import { layerCatalogConfig } from "../../constants/discover";

import {
  addCompletedVectorLayer,
  findOverlappingIndex,
  getPreferredLayerId,
  getPreferredVectorLayerId,
  getSelectedFeature,
  setSecondaryInfoBoxElements,
  setFeatures,
  setOverlappingFeatures,
  setSelectedFeature,
  setPreferredLayerId,
  type VectorFeatureInfo,
} from "../../store/slices/features";
import {
  getBackgroundLayer,
  getLayers,
  getSelected3dByCategory,
} from "../../store/slices/mapping";
import {
  getTriggerFeatureInfoUpdate,
  getUIMode,
  UIMode,
} from "../../store/slices/ui";

import store from "../../store";
import {
  PLACEHOLDER_FEATURE_ID,
  createPlaceholderVectorFeature,
  createVectorFeature,
  onClickTopicMap,
  onSelectionChangedVector,
} from "../../components/GeoportalMap/topicmap.utils";
import { addFeatureInfoCrosshair } from "../../components/feature-info/featureInfoMarker";
import { useSelectionForwarding } from "./useSelectionForwarding";

const MAX_SELECTION_COUNT = 10;
// a big crack can hold many small ones
const MAX_OVERLAPPING_COUNT = 20;

const RECLICK_DELAY_MS = 250;

/** The identity a feature keeps across tiles and queries. */
const featureKeyOf = (
  feature:
    | { source?: string; sourceLayer?: string; id?: string | number }
    | null
    | undefined
) =>
  feature?.id === undefined || feature?.id === null || !feature.source
    ? undefined
    : `${feature.source}|${feature.sourceLayer ?? ""}|${String(feature.id)}`;

/**
 * What a click adds to a hit before the infobox mapping ever sees it.
 *
 * `SelectionManager.enrichHits` attaches `carmaInfo` to every hit it returns,
 * and `targetProperties` where the layer configures a property target. A
 * feature published by an addon comes straight from `queryRenderedFeatures` and
 * has neither, and the mapping functions read them: without `carmaInfo` the
 * ALKIS mapping returns null, `createVectorFeature` then returns undefined, and
 * nothing is dispatched — the feature is drawn as selected and the infobox
 * keeps showing whatever was clicked last.
 */
const enrichSelectedFeature = (
  feature: maplibregl.MapGeoJSONFeature,
  map: maplibregl.Map | null | undefined
): maplibregl.MapGeoJSONFeature => {
  const carmaConf = getCarmaConf(feature);
  const properties: Record<string, unknown> = {
    ...feature.properties,
    carmaInfo: {
      source: feature.source,
      sourceLayer: feature.sourceLayer,
      layerId: feature.layer?.id,
    },
  };

  if (map && carmaConf?.propertyTarget) {
    const targetProps = resolvePropertyTarget(
      map,
      feature.id,
      carmaConf.propertyTarget
    );
    if (targetProps) properties.targetProperties = targetProps;
  }

  // a copy: the queried feature belongs to the addon that published it
  return { ...feature, properties } as maplibregl.MapGeoJSONFeature;
};

/**
 * A point inside the feature's extent, standing in for the click position.
 *
 * `createVectorFeature` takes the click's lng/lat, which a selection published
 * by an addon does not have. It is only used for the legacy GetFeatureInfo URL
 * and the position readout, so the centre of the geometry's extent is a fair
 * stand-in for "where the user is looking".
 */
const extentCentreOf = (
  geometry: GeoJSON.Geometry | undefined
): maplibregl.LngLat | undefined => {
  if (!geometry || geometry.type === "GeometryCollection") return undefined;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  const visit = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") {
      const [lng, lat] = value as [number, number];
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
      return;
    }
    for (const entry of value) visit(entry);
  };
  visit(geometry.coordinates);
  if (minLng === Infinity) return undefined;
  return new maplibregl.LngLat((minLng + maxLng) / 2, (minLat + maxLat) / 2);
};

type ClickPos = [number, number] | null;

type SelectionEvent = {
  hits: maplibregl.MapGeoJSONFeature[];
  hit: maplibregl.MapGeoJSONFeature | undefined;
  latlng: maplibregl.LngLat;
  semanticIdentifier?: string;
};

const getStyleLayerIdCandidates = (hit: maplibregl.MapGeoJSONFeature) => {
  const styleLayerId = hit.layer?.id;
  if (!styleLayerId) {
    return [];
  }
  const candidates = [styleLayerId];
  const layerId = hit.layer?.metadata?.["layer-id"];
  if (typeof layerId === "string") {
    for (const separator of ["::", "-"]) {
      const prefix = `${layerId}${separator}`;
      if (styleLayerId.startsWith(prefix)) {
        candidates.push(styleLayerId.slice(prefix.length));
        break;
      }
    }
  }
  return candidates;
};

const isSameSourceLayer = (
  a: maplibregl.MapGeoJSONFeature,
  b: maplibregl.MapGeoJSONFeature
) => a.source === b.source && a.sourceLayer === b.sourceLayer;

const isArea = (hit: maplibregl.MapGeoJSONFeature) =>
  hit.geometry.type === "Polygon" || hit.geometry.type === "MultiPolygon";

/**
 * A symbol's hit box is its whole icon image, rotated and padded, so densely
 * placed icons (e.g. panorama arrows a few meters apart) overlap and the
 * topmost box is often a neighbor of the icon under the cursor. For a point
 * hit, the point of the same source-layer nearest to the click wins instead.
 */
const pickNearestPoint = (
  hits: maplibregl.MapGeoJSONFeature[],
  topmost: maplibregl.MapGeoJSONFeature,
  latlng: maplibregl.LngLat
) => {
  if (topmost.geometry.type !== "Point") {
    return topmost;
  }
  const click = point([latlng.lng, latlng.lat]);
  let nearest = topmost;
  let nearestDistance = Infinity;
  for (const hit of hits) {
    if (hit.geometry.type !== "Point" || !isSameSourceLayer(hit, topmost)) {
      continue;
    }
    const hitDistance = distance(click, point(hit.geometry.coordinates));
    if (hitDistance < nearestDistance) {
      nearest = hit;
      nearestDistance = hitDistance;
    }
  }
  return nearest;
};

/**
 * The hits of the same source and source-layer as the picked one (e.g. all
 * cracks under the cursor, but not the road polygon below them), topmost
 * first. Features cut at tile borders come back once per tile, so they are
 * deduplicated.
 */
const getOverlappingHits = (
  hits: maplibregl.MapGeoJSONFeature[],
  picked: maplibregl.MapGeoJSONFeature,
  maxCount: number
) => {
  const byKey = new Map<unknown, maplibregl.MapGeoJSONFeature>();
  for (const hit of hits) {
    if (!isSameSourceLayer(hit, picked)) {
      continue;
    }
    const key = hit.id ?? JSON.stringify(hit.properties);
    if (!byKey.has(key) || hit === picked) {
      byKey.set(key, hit);
    }
  }
  const overlapping = [...byKey.values()].slice(0, maxCount);
  if (!overlapping.includes(picked)) {
    return [picked, ...overlapping.slice(0, maxCount - 1)];
  }
  return overlapping;
};

/**
 * Features of the picked one's source that lie in or overlap its shape, e.g.
 * a small crack inside a big one, which a click on the big one doesn't hit.
 * Nearest to the click first. Only what is rendered in the viewport is found.
 */
const getHitsInShape = (
  map: maplibregl.Map,
  picked: maplibregl.MapGeoJSONFeature,
  latlng: maplibregl.LngLat
) => {
  const shape = turfFeature(picked.geometry);
  const [west, south, east, north] = bbox(shape);
  const candidates = map
    .queryRenderedFeatures([
      map.project([west, north]),
      map.project([east, south]),
    ])
    .filter(
      (hit) =>
        isSameSourceLayer(hit, picked) &&
        !hit.layer.id.includes("selection") &&
        !isHiddenByOpacity(hit) &&
        booleanIntersects(turfFeature(hit.geometry), shape)
    );
  const click = point([latlng.lng, latlng.lat]);
  const distanceOf = (hit: maplibregl.MapGeoJSONFeature) =>
    distance(click, centroid(turfFeature(hit.geometry)));
  return candidates
    .map((hit) => ({ hit, distance: distanceOf(hit) }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ hit }) => hit);
};

const background3dLayers = new Map<string, Promise<Layer | null>>();

/**
 * The styles of the background's `libre3d` option are no stack layers, so a hit on them finds
 * no layer to build its info box from. They get the layer a drop of the same
 * style url makes (keywords such as `infoBoxMapping` become its `conf`), so a
 * background style answers a click like the dropped one.
 */
const findBackground3dLayer = (
  layerId: unknown
): Promise<Layer | null> | undefined => {
  const state = store.getState();
  const backgroundId = getBackgroundLayer(state)?.id;
  const option = backgroundId
    ? getLibre3dOption(
        findBackgroundCategory(backgroundId),
        getSelected3dByCategory(state)[backgroundId]
      )
    : undefined;
  // the merged style names a layer by its libre layer name (see
  // useLibreLayers), the imperative composer by the slugified url
  const matches = (url: string, index: number) =>
    layerId === `bg3d-${index}` || slugifyUrl(url) === layerId;
  const styleUrl =
    option?.styles.find(matches) ?? option?.shadowStyles?.find(matches);
  if (!styleUrl) {
    return undefined;
  }
  let layer = background3dLayers.get(styleUrl);
  if (!layer) {
    layer = (async () => {
      const style = await loadVectorStyle(
        styleUrl,
        layerCatalogConfig.vectorTileServerUrl
      );
      const { item } = buildVectorStyleItem({
        styleRef: styleUrl,
        style,
        id: `custom:${styleUrl}`,
        fallbackTitle: styleUrlTitle(styleUrl),
      });
      return (await parseToMapLayer(item, false, true)) as Layer | null;
    })().catch((error) => {
      // a failed fetch must not stick, the next click tries again
      background3dLayers.delete(styleUrl);
      console.warn("[BG3D-SELECT] background style layer failed", error);
      return null;
    });
    background3dLayers.set(styleUrl, layer);
  }
  return layer;
};

/**
 * Mirrors resolveHit/getSemanticMatch of the Leaflet path: a gazetteer hit that
 * carries a semantic identifier (e.g. a land parcel) selects the hit belonging
 * to the matching layer instead of the topmost one. Hits are already ordered
 * topmost first, so the first match wins.
 */
const resolveSemanticHit = (
  hits: maplibregl.MapGeoJSONFeature[],
  layers: ReturnType<typeof getLayers>,
  semanticIdentifier: string | undefined
) => {
  if (!semanticIdentifier) {
    return undefined;
  }
  return hits.find((hit) => {
    const layerId = hit.layer?.metadata?.["layer-id"];
    const layer = layers.find((l) => l.id === layerId);
    const semanticInfo = layer?.conf?.semanticInfo as
      | Record<string, { layers: string[] }>
      | undefined;
    const semanticEntry = semanticInfo?.[semanticIdentifier];
    if (!semanticEntry) {
      return false;
    }
    const candidates = getStyleLayerIdCandidates(hit);
    return candidates.some((id) => semanticEntry.layers?.includes(id));
  });
};

/**
 * Wires the geoportal's click-to-infobox flow onto a maplibre map via the
 * onSelectionChanged callback exposed by LibreMap / CarmaMap. Mirrors the
 * shape used by useCreateCismapLayers for the Leaflet path so the same
 * dispatch logic (onClickTopicMap, onSelectionChangedVector, createFeature)
 * drives the Redux selectedFeature without registering a second click
 * handler on the map.
 */
export const useLibreMapSelectionHandler = (
  libreMap: maplibregl.Map | null | undefined
) => {
  const dispatch = useDispatch();
  const uiMode = useSelector(getUIMode);
  const uiModeRef = useRef(uiMode);
  useEffect(() => {
    uiModeRef.current = uiMode;
  }, [uiMode]);

  const libreMapRef = useRef(libreMap);
  useEffect(() => {
    libreMapRef.current = libreMap;
  }, [libreMap]);

  const [pos, setPos] = useState<ClickPos>(null);
  const posRef = useRef<ClickPos>(pos);
  useEffect(() => {
    posRef.current = pos;
  }, [pos]);
  const featureInfoMarkerRef = useRef<maplibregl.Marker | null>(null);

  const removeFeatureInfoMarker = useCallback(() => {
    if (featureInfoMarkerRef.current) {
      featureInfoMarkerRef.current.remove();
      featureInfoMarkerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (uiMode !== UIMode.FEATURE_INFO) {
      removeFeatureInfoMarker();
      setPos(null);
    }
  }, [uiMode, removeFeatureInfoMarker]);

  useEffect(() => removeFeatureInfoMarker, [removeFeatureInfoMarker]);

  const {
    selectFeature: selectMapFeature,
    clearSelection: clearMapSelection,
    selectedFeatureId: mapSelectedFeatureId,
    selectionVersion: mapSelectionVersion,
    rawFeature: contextRawFeature,
  } = useMapSelection();
  const selectedFeature = useSelector(getSelectedFeature);
  useEffect(() => {
    const feature = selectedFeature as {
      sourceFeature?: maplibregl.MapGeoJSONFeature;
    } | null;
    const sourceFeature = feature?.sourceFeature;
    if (!sourceFeature?.source) {
      clearMapSelection();
      return;
    }
    selectMapFeature(
      {
        source: sourceFeature.source,
        sourceLayer: sourceFeature.sourceLayer,
        id: sourceFeature.id as string | number | undefined,
      },
      sourceFeature
    );
  }, [selectedFeature, selectMapFeature, clearMapSelection]);

  // The other direction: a selection cleared through the context by someone
  // other than the map (an addon dropping the feature it picked) must take the
  // redux feature with it, or the info box stays and the next click on that
  // feature counts as a re-click and zooms. The map's own click cycle clears
  // the context as well, right after handing the click to
  // handleSelectionChanged, so the change that follows a click is the map's and
  // is skipped; the redux feature for that click arrives on its own.
  const clickClearPendingRef = useRef(false);
  useEffect(() => {
    if (clickClearPendingRef.current) {
      clickClearPendingRef.current = false;
      return;
    }
    if (mapSelectedFeatureId) {
      return;
    }
    const current = getSelectedFeature(store.getState()) as {
      sourceFeature?: maplibregl.MapGeoJSONFeature;
    } | null;
    if (current?.sourceFeature?.source) {
      dispatch(setSelectedFeature(null));
    }
  }, [mapSelectionVersion, mapSelectedFeatureId, dispatch]);

  // styles that draw one object from several source-layers need `selected` on
  // every one of them; this runs after LibreMap has applied it to the primary
  useSelectionForwarding(libreMap);

  const layers = useSelector(getLayers);
  const triggerFeatureInfoUpdate = useSelector(getTriggerFeatureInfoUpdate);
  const layerStackSignature = useMemo(
    () => layers.map((l) => `${l.id}:${l.visible ? 1 : 0}`).join("|"),
    [layers]
  );

  const replayFeatureInfoClick = useCallback(() => {
    const map = libreMapRef.current;
    const clickPos = posRef.current;
    if (!map || !clickPos || uiModeRef.current !== UIMode.FEATURE_INFO) {
      return;
    }
    const fireClick = () => {
      const lngLat = new maplibregl.LngLat(clickPos[1], clickPos[0]);
      const point = map.project(lngLat);
      map.fire("click", { lngLat, point });
    };
    if (map.isStyleLoaded()) {
      fireClick();
    } else {
      map.once("idle", fireClick);
    }
  }, []);

  const didMountLayerSyncRef = useRef(false);
  useEffect(() => {
    if (!didMountLayerSyncRef.current) {
      didMountLayerSyncRef.current = true;
      return;
    }
    if (uiModeRef.current !== UIMode.FEATURE_INFO || !posRef.current) {
      return;
    }
    const timeout = setTimeout(replayFeatureInfoClick, RECLICK_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [layerStackSignature, triggerFeatureInfoUpdate, replayFeatureInfoClick]);

  // scale dependent layers answer differently per zoom, so the feature info
  // follows the zoom; a pan or rotate keeps the zoom and needs no new query
  const queriedZoomRef = useRef<number | null>(null);
  useEffect(() => {
    if (!libreMap) {
      return;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const onZoomEnd = () => {
      if (uiModeRef.current !== UIMode.FEATURE_INFO || !posRef.current) {
        return;
      }
      if (queriedZoomRef.current === libreMap.getZoom()) {
        return;
      }
      clearTimeout(timeout);
      timeout = setTimeout(replayFeatureInfoClick, RECLICK_DELAY_MS);
    };
    libreMap.on("zoomend", onZoomEnd);
    return () => {
      clearTimeout(timeout);
      libreMap.off("zoomend", onZoomEnd);
    };
  }, [libreMap, replayFeatureInfoClick]);

  const handleSelectionChanged = useCallback(
    async (e: SelectionEvent) => {
      // the map clears the context in this same click; see the effect above
      clickClearPendingRef.current = true;
      setPos([e.latlng.lat, e.latlng.lng]);
      queriedZoomRef.current = libreMapRef.current?.getZoom() ?? null;

      const currentIsModeFeatureInfo =
        uiModeRef.current === UIMode.FEATURE_INFO;
      const map = libreMapRef.current;

      if (currentIsModeFeatureInfo) {
        if (map) {
          if (featureInfoMarkerRef.current) {
            featureInfoMarkerRef.current.setLngLat([
              e.latlng.lng,
              e.latlng.lat,
            ]);
          } else {
            featureInfoMarkerRef.current = addFeatureInfoCrosshair(map, {
              lat: e.latlng.lat,
              lng: e.latlng.lng,
            });
          }
        }

        const currentLayers = getLayers(store.getState());
        const hitsByLayer = currentLayers
          .map((layer) => ({
            hits: e.hits.filter(
              (hit) => hit.layer?.metadata?.["layer-id"] === layer.id
            ),
            layerId: layer.id,
          }))
          .filter((entry) => entry.hits.length > 0);

        hitsByLayer.forEach((layerHit) => {
          const layer = currentLayers.find((l) => l.id === layerHit.layerId);
          if (!layer) {
            return;
          }
          const limitedHits = layerHit.hits.slice(0, MAX_SELECTION_COUNT);
          const normalizedLimitedHits: maplibregl.MapGeoJSONFeature[] = [];
          limitedHits.forEach((hit) => {
            if (!normalizedLimitedHits.some((h) => h.id === hit.id)) {
              normalizedLimitedHits.push(hit);
            }
          });

          onSelectionChangedVector(
            {
              hits: normalizedLimitedHits,
              hit: normalizedLimitedHits[0],
              latlng: e.latlng,
            },
            {
              layer,
              dispatch,
              // selectionHandler is used by the Leaflet flow to collect hits
              // into a globalHits state for cross-effects; the CarmaMap path
              // does not need that state, so we pass a no-op.
              selectionHandler: () => {},
              map,
              store,
            }
          );
        });

        // Mark vector layers that received no hits as completed. Otherwise
        // the polling await inside onClickTopicMap (waiting for every
        // queryable vector layer to appear in completedVectorLayers) never
        // resolves on an empty-area click, leaving the stale infobox in
        // place. onSelectionChangedVector dispatches this itself for layers
        // it processes; here we cover the layers it never sees.
        const layersWithHits = new Set(hitsByLayer.map((h) => h.layerId));
        currentLayers
          .filter((l) => l.layerType === "vector" && !layersWithHits.has(l.id))
          .forEach((l) => {
            dispatch(addCompletedVectorLayer(l.id));
          });

        onClickTopicMap(
          {
            latlng: e.latlng,
          },
          {
            dispatch,
            mode: uiModeRef.current,
            store,
            zoom: map ? map.getZoom() + 1 : 0,
            map,
          }
        );
      } else {
        dispatch(setSecondaryInfoBoxElements([]));
        dispatch(setFeatures([]));
        dispatch(setPreferredLayerId(""));

        if (e.hits.length === 0) {
          dispatch(setSelectedFeature(null));
          return;
        }

        const currentLayers = getLayers(store.getState());
        const selectedVectorFeature =
          resolveSemanticHit(e.hits, currentLayers, e.semanticIdentifier) ??
          pickNearestPoint(e.hits, e.hits[0], e.latlng);
        const layerId = selectedVectorFeature.layer?.metadata?.["layer-id"];
        const layer =
          currentLayers.find((l) => l.id === layerId) ??
          (await findBackground3dLayer(layerId));
        if (!layer) {
          dispatch(setSelectedFeature(null));
          return;
        }

        const currentSelected = getSelectedFeature(store.getState()) as {
          id?: string | number;
          vectorId?: string | number;
        } | null;
        // a style layer opts out with `metadata.carmaConf.zoomOnReclick: false`
        const zoomOnReclick =
          selectedVectorFeature.id != null &&
          (currentSelected?.id === layer.id ||
            currentSelected?.id === PLACEHOLDER_FEATURE_ID) &&
          currentSelected?.vectorId === selectedVectorFeature.id &&
          getCarmaConf(selectedVectorFeature)?.zoomOnReclick !== false;

        if (!layer.queryable) {
          const placeholder = createPlaceholderVectorFeature(
            layer,
            selectedVectorFeature
          );
          dispatch(setSelectedFeature(placeholder));
          if (zoomOnReclick && map) {
            utils.zoomToFeature({
              selectedFeature: placeholder,
              libreMap: map,
            });
          }
          return;
        }

        const buildFeatures = async (hits: maplibregl.MapGeoJSONFeature[]) =>
          (
            await Promise.all(
              hits.map((hit) => createVectorFeature(layer, hit, map, e.latlng))
            )
          ).filter((f): f is NonNullable<typeof f> => !!f);

        // Only areas really overlap; points under the cursor are just icon
        // boxes of neighbors and get no stepping.
        const hitsAtClick = isArea(selectedVectorFeature)
          ? getOverlappingHits(
              e.hits,
              selectedVectorFeature,
              MAX_OVERLAPPING_COUNT
            )
          : [selectedVectorFeature];
        const featuresAtClick = await buildFeatures(hitsAtClick);
        const pickedFeature = featuresAtClick.find(
          (f) => f.sourceFeature === selectedVectorFeature
        );

        // Stepping happens on the highlight photo, so only then the group
        // grows by the features inside the picked one's shape.
        let overlappingFeatures = featuresAtClick;
        if (map && pickedFeature?.properties?.fotoHighlight) {
          const inShape = getOverlappingHits(
            [
              ...hitsAtClick,
              ...getHitsInShape(map, selectedVectorFeature, e.latlng),
            ],
            selectedVectorFeature,
            MAX_OVERLAPPING_COUNT
          ).slice(hitsAtClick.length);
          overlappingFeatures = [
            ...featuresAtClick,
            ...(await buildFeatures(inShape)),
          ];
        }

        // After stepping through the overlapping features, a click on the
        // same spot keeps the one shown (if it is under the cursor) and
        // counts as a reclick, instead of jumping back to the topmost.
        const currentAtClick =
          featuresAtClick[
            findOverlappingIndex(
              featuresAtClick,
              currentSelected as VectorFeatureInfo | null
            )
          ];
        const feature = currentAtClick ?? pickedFeature;
        const zoom = currentAtClick
          ? getCarmaConf(currentAtClick.sourceFeature)?.zoomOnReclick !== false
          : zoomOnReclick;

        dispatch(setOverlappingFeatures(overlappingFeatures));
        if (feature) {
          dispatch(setSelectedFeature(feature));
          if (zoom && map) {
            utils.zoomToFeature({ selectedFeature: feature, libreMap: map });
          }
        } else {
          dispatch(setSelectedFeature(null));
        }
      }
    },
    [dispatch]
  );

  /**
   * The other direction: a selection published into the map selection context
   * becomes the app's selected feature.
   *
   * Everything above flows one way, from the store into the context, because
   * clicking was the only way this app selected anything. An addon that
   * publishes a selection — arrow-key navigation does — was therefore drawn as
   * selected and nothing else: the infobox kept showing the feature clicked
   * before it, and the store still held that one, so clicking it again counted
   * as a re-click and zoomed to it.
   *
   * It goes through `handleSelectionChanged` rather than beside it, as the hit a
   * click would have produced, so the infobox is built by exactly the code a
   * click runs. The store's feature carries the `sourceFeature` it was built
   * from, so comparing identities tells an addon's selection from the echo of
   * this app's own and ends the round trip.
   */
  useEffect(() => {
    if (!contextRawFeature) return;

    const current = getSelectedFeature(store.getState()) as {
      sourceFeature?: maplibregl.MapGeoJSONFeature;
    } | null;
    if (
      featureKeyOf(contextRawFeature) === featureKeyOf(current?.sourceFeature)
    ) {
      return;
    }

    const map = libreMapRef.current;
    const latlng = extentCentreOf(contextRawFeature.geometry);
    if (!map || !latlng) return;

    // `SelectionManager` enriches real hits before the app ever sees them;
    // a feature from `queryRenderedFeatures` needs the same treatment
    const hit = enrichSelectedFeature(contextRawFeature, map);
    const layerId = hit.layer?.metadata?.["layer-id"];
    const layer = getLayers(store.getState()).find(
      (entry) => entry.id === layerId
    );
    console.info("[SELECTION_SYNC] building infobox feature", {
      layerId,
      layerFound: !!layer,
      propertyKeys: Object.keys(hit.properties ?? {}),
      infoboxMapping: Array.isArray(layer?.conf?.infoboxMapping)
        ? (layer.conf.infoboxMapping as string[]).join("\n")
        : layer?.conf?.infoboxMapping,
    });
    if (!layer) return;

    void createVectorFeature(layer, hit, map, latlng).then((feature) => {
      console.info("[SELECTION_SYNC] built", { hasFeature: !!feature });
      if (feature) dispatch(setSelectedFeature(feature));
    });
    // `mapSelectionVersion` stands for a reselection of the same feature object
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextRawFeature, mapSelectionVersion, dispatch]);

  // Pre-select the preferred hit (sticky layer from the infobox thumbnail
  // switcher) before CarmaMap applies its default visual selection on the
  // topmost hit. Without this, clicks in feature-info mode flicker: CarmaMap
  // briefly highlights the topmost feature, then onClickTopicMap resolves
  // async and dispatches the preferred feature, which switches the highlight.
  // Reading directly from the store keeps the callback closure-free.
  const selectFromHits = useCallback((hits: maplibregl.MapGeoJSONFeature[]) => {
    if (uiModeRef.current !== UIMode.FEATURE_INFO) {
      return hits[0];
    }
    const state = store.getState();
    const preferredLayerId = getPreferredLayerId(state);
    const preferredVectorLayerId = getPreferredVectorLayerId(state);

    if (preferredLayerId) {
      const match = hits.find(
        (h) => h.layer?.metadata?.["layer-id"] === preferredLayerId
      );
      if (match) {
        return match;
      }
    }
    if (preferredVectorLayerId) {
      const match = hits.find((h) => h.id === preferredVectorLayerId);
      if (match) {
        return match;
      }
    }
    return hits[0];
  }, []);

  return {
    pos,
    onSelectionChanged: handleSelectionChanged,
    selectFromHits,
  };
};
