import {
  useCallback,
  useSyncExternalStore,
  useEffect,
  useState,
  useRef,
} from "react";

import * as turf from "@turf/turf";
import maplibregl from "maplibre-gl";
import { getFromWebMercatorToWGS84 } from "@carma-geo/proj";
// Import from portals - SelectionProvider is a shared concern
import { useSelection } from "@carma-appframeworks/portals";

import { getSharedThreeBaseMode } from "../lib/runtime/integrations/shared-three-surface-height";
import { getGazetteerArea } from "../lib/runtime/integrations/shared-three-map-style-material";
import { drawGazetteerArea } from "../utils/gazetteerArea";
import { useMarkerOnSurface } from "../hooks/useMarkerOnSurface";
import {
  createGazetteerMarker,
  publishGazetteerMarker,
} from "../utils/gazetteerMarker";

interface SelectionContentProps {
  map: maplibregl.Map | null;
}

// Purely decorative layers for the gazetteer/area overlay. They sit on top of
// the style, so queryRenderedFeatures reports them as the topmost hit; the hit
// filters in LibreMap must drop them or they shadow real feature selections.
const MASK_LAYER_ID = "mask-layer";
const FEATURE_FILL_LAYER_ID = "feature-fill";
const FEATURE_OUTLINE_LAYER_ID = "feature-outline";

export const SELECTION_OVERLAY_LAYER_IDS = [
  MASK_LAYER_ID,
  FEATURE_FILL_LAYER_ID,
  FEATURE_OUTLINE_LAYER_ID,
];

// The overlay feature arrives in EPSG:3857; MapLibre needs EPSG:4326.
const toWgs84Feature = (overlayFeature: unknown) => {
  const featureGeoJSON = JSON.parse(JSON.stringify(overlayFeature));

  if (
    featureGeoJSON.geometry?.type === "Polygon" ||
    featureGeoJSON.geometry?.type === "MultiPolygon"
  ) {
    turf.coordEach(featureGeoJSON, (coordinate) => {
      const [lng, lat] = getFromWebMercatorToWGS84([
        coordinate[0],
        coordinate[1],
      ]);
      coordinate[0] = lng;
      coordinate[1] = lat;
    });

    if (featureGeoJSON.geometry.crs) {
      featureGeoJSON.geometry.crs = {
        type: "name",
        properties: {
          name: "EPSG:4326",
        },
      };
    }
  }

  return featureGeoJSON;
};

export const LibreMapSelectionContent = ({ map }: SelectionContentProps) => {
  const [marker, setMarker] = useState<maplibregl.Marker | undefined>();
  const { selection, overlayFeature } = useSelection();
  const maskSourceId = useRef("mask-source");
  const maskLayerId = useRef(MASK_LAYER_ID);
  const featureSourceId = useRef("feature-source");

  const area = selection?.isAreaSelection ? overlayFeature?.geometry : null;
  const subscribe = useCallback(
    (sync: () => void) => {
      if (!map || !area) return () => {};
      map.on("styledata", sync);
      map.on("idle", sync);
      return () => {
        map.off("styledata", sync);
        map.off("idle", sync);
      };
    },
    [map, area]
  );
  const base = useSyncExternalStore(subscribe, () =>
    map && area ? getSharedThreeBaseMode(map) : null
  );

  useEffect(() => {
    if (
      !map ||
      !base ||
      (area?.type !== "Polygon" && area?.type !== "MultiPolygon")
    )
      return;
    const picture = drawGazetteerArea(area);
    if (!picture) return;
    const mask = getGazetteerArea(map);
    mask.publish(picture.canvas, picture.extent);
    map.triggerRepaint();
    return () => {
      mask.clear();
      map.triggerRepaint();
    };
  }, [map, base, area]);

  useMarkerOnSurface(map, marker);

  useEffect(() => {
    if (!map || !selection || selection.isAreaSelection) {
      setMarker(undefined);
      return;
    }
    const pos = getFromWebMercatorToWGS84([selection.x, selection.y]);
    const newMarker = createGazetteerMarker(selection.glyph);
    // shown by useMarkerOnSurface once the ground under it is known
    newMarker.getElement().style.visibility = "hidden";
    setMarker(newMarker.setLngLat([pos[0], pos[1]]).addTo(map));
    const unpublish = publishGazetteerMarker(map, newMarker, selection.glyph);
    return () => {
      unpublish();
      newMarker.remove();
    };
  }, [selection, map]);

  useEffect(() => {
    // Clean up any existing mask layers when component unmounts or when selection changes
    return () => {
      try {
        if (map && map.getStyle()) {
          if (map.getLayer(maskLayerId.current)) {
            map.removeLayer(maskLayerId.current);
          }
          if (map.getSource(maskSourceId.current)) {
            map.removeSource(maskSourceId.current);
          }
          if (map.getLayer(FEATURE_OUTLINE_LAYER_ID)) {
            map.removeLayer(FEATURE_OUTLINE_LAYER_ID);
          }
          if (map.getLayer(FEATURE_FILL_LAYER_ID)) {
            map.removeLayer(FEATURE_FILL_LAYER_ID);
          }
          if (map.getSource(featureSourceId.current)) {
            map.removeSource(featureSourceId.current);
          }
        }
      } catch (error) {
        // Map was already destroyed during fast reload, ignore cleanup errors
      }
    };
  }, [map, selection, overlayFeature, base]);

  // Rebuilding the overlay is driven by `overlayFeature`/`selection`, but a
  // `setStyle` (background switch, layer add/remove) drops every imperatively
  // added source and layer. So the same builder also runs on `styledata`,
  // where it only steps in when the layers really went missing.
  useEffect(() => {
    if (!(map && overlayFeature && selection?.isAreaSelection)) return;

    // Mesh already covers the ground. In LoD2, MapLibre paints the ground
    // and the 3D Tiles shader handles the buildings.
    if (base === "mesh") return;
    const opacity = base === "lod2" ? 0.35 : 0.5;
    const applyOverlay = (rebuild: boolean) => {
      // Nothing was wiped and no new data to push: leave the overlay alone
      // rather than redoing the turf.difference on every style event.
      if (!rebuild && map.getLayer(maskLayerId.current)) return;
      // Create a mask that covers the entire viewport except for the feature
      try {
        const bounds = map.getBounds();
        const sw = bounds.getSouthWest();
        const ne = bounds.getNorthEast();

        const padding = 1; // degrees
        const worldBbox = [
          sw.lng - padding,
          sw.lat - padding,
          ne.lng + padding,
          ne.lat + padding,
        ];
        // @ts-expect-error turf types
        const worldPolygon = turf.bboxPolygon(worldBbox);

        const featureGeoJSON = toWgs84Feature(overlayFeature);

        // Add the feature source for highlighting the actual feature
        if (!map.getSource(featureSourceId.current)) {
          map.addSource(featureSourceId.current, {
            type: "geojson",
            data: featureGeoJSON,
          });
        } else {
          const source = map.getSource(
            featureSourceId.current
          ) as maplibregl.GeoJSONSource;
          source.setData(featureGeoJSON);
        }

        // Add the mask source (using the world polygon directly instead of a difference)
        if (!map.getSource(maskSourceId.current)) {
          map.addSource(maskSourceId.current, {
            type: "geojson",
            data: worldPolygon,
          });
        } else {
          const source = map.getSource(
            maskSourceId.current
          ) as maplibregl.GeoJSONSource;
          source.setData(worldPolygon);
        }

        // Create a mask using a feature-state filter instead of a separate polygon
        if (map.getLayer(FEATURE_FILL_LAYER_ID)) {
          map.removeLayer(FEATURE_FILL_LAYER_ID);
        }
        map.addLayer({
          id: FEATURE_FILL_LAYER_ID,
          type: "fill",
          source: featureSourceId.current,
          paint: {
            "fill-color": "#ffffff", // White fill to show the map underneath
            "fill-opacity": 0.0, // Completely transparent
          },
        });

        // Add the feature outline layer
        if (map.getLayer(FEATURE_OUTLINE_LAYER_ID)) {
          map.removeLayer(FEATURE_OUTLINE_LAYER_ID);
        }
        map.addLayer({
          id: FEATURE_OUTLINE_LAYER_ID,
          type: "line",
          source: featureSourceId.current,
          paint: {
            "line-color": "#3388ff", // Blue outline
            "line-width": 3,
          },
        });

        // Now add the mask layer as an inverted polygon
        try {
          const mask = turf.difference(
            turf.featureCollection([worldPolygon, featureGeoJSON])
          );

          if (mask) {
            if (!map.getSource(maskSourceId.current)) {
              map.addSource(maskSourceId.current, {
                type: "geojson",
                data: mask,
              });
            } else {
              const source = map.getSource(
                maskSourceId.current
              ) as maplibregl.GeoJSONSource;
              source.setData(mask);
            }

            if (map.getLayer(maskLayerId.current)) {
              map.removeLayer(maskLayerId.current);
            }
            map.addLayer(
              {
                id: maskLayerId.current,
                type: "fill",
                source: maskSourceId.current,
                paint: {
                  "fill-color": "#000000",
                  "fill-opacity": opacity,
                },
              },
              FEATURE_FILL_LAYER_ID
            );
          }
        } catch (maskError) {
          console.error("Error creating mask with turf.difference:", maskError);
          // Fallback: just add a semi-transparent overlay to the whole map
          if (!map.getSource(maskSourceId.current)) {
            map.addSource(maskSourceId.current, {
              type: "geojson",
              data: worldPolygon,
            });
          } else {
            const source = map.getSource(
              maskSourceId.current
            ) as maplibregl.GeoJSONSource;
            source.setData(worldPolygon);
          }

          if (map.getLayer(maskLayerId.current)) {
            map.removeLayer(maskLayerId.current);
          }
          map.addLayer({
            id: maskLayerId.current,
            type: "fill",
            source: maskSourceId.current,
            paint: {
              "fill-color": "#000000",
              "fill-opacity": opacity,
            },
          });
        }
      } catch (error) {
        console.error("Error creating mask:", error);
      }
    };

    applyOverlay(true);

    const onStyleData = () => applyOverlay(false);
    map.on("styledata", onStyleData);
    return () => {
      map.off("styledata", onStyleData);
    };
  }, [map, overlayFeature, selection, base]);

  // Framing the hit is a one-off reaction to a fresh selection, so it stays out
  // of the builder above: a restyle must not yank the camera back.
  useEffect(() => {
    if (!(map && overlayFeature && selection?.isAreaSelection)) return;
    if (
      !selection.selectionTimestamp ||
      Date.now() - selection.selectionTimestamp >= 1000
    ) {
      return;
    }

    try {
      const featureGeoJSON = toWgs84Feature(overlayFeature);
      if (
        featureGeoJSON.geometry?.type === "Polygon" ||
        featureGeoJSON.geometry?.type === "MultiPolygon"
      ) {
        const [west, south, east, north] = turf.bbox(featureGeoJSON, {
          recompute: true,
        });
        if ([west, south, east, north].every(Number.isFinite)) {
          map.fitBounds(
            [
              [west, south],
              [east, north],
            ],
            { padding: 50, maxZoom: 18 }
          );
        }
      }
    } catch (fitError) {
      console.error("Error fitting bounds:", fitError);
    }
  }, [map, overlayFeature, selection]);

  if (selection?.isAreaSelection) {
    return overlayFeature && <></>;
  } else {
    return <></>;
  }
};
