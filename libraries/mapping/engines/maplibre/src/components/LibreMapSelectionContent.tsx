import { useEffect, useState, useRef } from "react";

import * as turf from "@turf/turf";
import maplibregl from "maplibre-gl";
import proj4 from "proj4";

import { proj4crs3857def, proj4crs4326def } from "@carma-mapping/utils";
// Import from portals - SelectionProvider is a shared concern
import { useSelection } from "@carma-appframeworks/portals";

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
    featureGeoJSON.geometry?.coordinates &&
    featureGeoJSON.geometry.type === "Polygon"
  ) {
    featureGeoJSON.geometry.coordinates =
      featureGeoJSON.geometry.coordinates.map((ring: number[][]) =>
        ring.map((coord: number[]) =>
          proj4(proj4crs3857def, proj4crs4326def, [coord[0], coord[1]])
        )
      );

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

  useMarkerOnSurface(map, marker);

  useEffect(() => {
    if (!map || !selection || selection.isAreaSelection) {
      setMarker(undefined);
      return;
    }
    const pos = proj4(proj4crs3857def, proj4crs4326def, [
      selection.x,
      selection.y,
    ]);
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
  }, [map, selection]);

  // Rebuilding the overlay is driven by `overlayFeature`/`selection`, but a
  // `setStyle` (background switch, layer add/remove) drops every imperatively
  // added source and layer. So the same builder also runs on `styledata`,
  // where it only steps in when the layers really went missing.
  useEffect(() => {
    if (!(map && overlayFeature && selection?.isAreaSelection)) return;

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
                  "fill-opacity": 0.5,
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
              "fill-opacity": 0.5,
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
  }, [map, overlayFeature, selection]);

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
        featureGeoJSON.geometry?.coordinates &&
        featureGeoJSON.geometry.type === "Polygon"
      ) {
        const coordinates = featureGeoJSON.geometry.coordinates[0];

        if (coordinates && coordinates.length > 0) {
          let minX = coordinates[0][0];
          let minY = coordinates[0][1];
          let maxX = coordinates[0][0];
          let maxY = coordinates[0][1];

          coordinates.forEach((coord: number[]) => {
            const x = coord[0];
            const y = coord[1];

            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
          });

          map.fitBounds(
            [
              [minX, minY],
              [maxX, maxY],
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
