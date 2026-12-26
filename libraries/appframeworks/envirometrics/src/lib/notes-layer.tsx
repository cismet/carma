import { useEffect, type ReactNode } from "react";
import { booleanPointInPolygon } from "@turf/turf";
import { notification } from "antd";
import type maplibregl from "maplibre-gl";

import type { LibreLayer } from "@carma-mapping/engines/maplibre";

/** what a note tells, as the apps' note data has it */
export type EnvirometricsNote = {
  titel: string;
  kategorie: string;
  beschreibung: ReactNode;
};

/** a note on the map, in WGS84 */
export type EnvirometricsNoteFeature = {
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
  note: EnvirometricsNote;
};

export type NotesLayerOptions = {
  /** MapLibre zoom from which the notes show and react */
  minZoom: number;
  color: string;
  opacity?: number;
};

/**
 * The notes as one fill layer. Only the geometry goes into the style; the
 * texts stay with `useNotesInteraction`.
 */
export const getNotesLayer = (
  id: string,
  features: EnvirometricsNoteFeature[],
  { minZoom, color, opacity = 0.7 }: NotesLayerOptions
): LibreLayer => ({
  type: "vector",
  name: id,
  carmaLayerId: id,
  style: {
    version: 8,
    sources: {
      [id]: {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: features.map(({ geometry }) => ({
            type: "Feature",
            properties: {},
            geometry,
          })),
        },
      },
    },
    layers: [
      {
        id,
        type: "fill",
        source: id,
        minzoom: minZoom,
        paint: { "fill-color": color, "fill-opacity": opacity },
      },
    ],
  },
});

const noteAt = (
  map: maplibregl.Map,
  lngLat: maplibregl.LngLat,
  features: EnvirometricsNoteFeature[],
  minZoom: number
) => {
  if (map.getZoom() < minZoom) return undefined;
  const point: [number, number] = [lngLat.lng, lngLat.lat];
  return features.find(({ geometry }) => booleanPointInPolygon(point, geometry));
};

/**
 * A click on a note shows its text in a notification, one at a time; on hover
 * the pointer and a tooltip mark it. The ids of a composed style carry a
 * prefix, so the hit is tested against the notes' own geometry.
 */
export const useNotesInteraction = (
  map: maplibregl.Map | null,
  features: EnvirometricsNoteFeature[],
  { minZoom, enabled = true }: { minZoom: number; enabled?: boolean }
) => {
  useEffect(() => {
    if (!map || !enabled || features.length === 0) return;
    let shown = false;
    let hovered: EnvirometricsNoteFeature | undefined;
    const canvas = map.getCanvas();
    const onClick = (event: maplibregl.MapMouseEvent) => {
      if (shown) return;
      const hit = noteAt(map, event.lngLat, features, minZoom);
      if (!hit) return;
      shown = true;
      notification.info({
        style: { width: 430, marginTop: 30, marginRight: -13 },
        duration: 15,
        message: (
          <span>
            <b>{hit.note.titel}</b> - {hit.note.kategorie}
          </span>
        ),
        description: hit.note.beschreibung,
        placement: "topRight",
        onClose: () => {
          shown = false;
        },
      });
    };
    const onMouseMove = (event: maplibregl.MapMouseEvent) => {
      const hit = noteAt(map, event.lngLat, features, minZoom);
      if (hit === hovered) return;
      hovered = hit;
      canvas.style.cursor = hit ? "pointer" : "";
      canvas.title = hit
        ? `${hit.note.kategorie}\nKlicken Sie für mehr Informationen`
        : "";
    };
    map.on("click", onClick);
    map.on("mousemove", onMouseMove);
    return () => {
      map.off("click", onClick);
      map.off("mousemove", onMouseMove);
      if (hovered) {
        canvas.style.cursor = "";
        canvas.title = "";
      }
    };
  }, [map, features, minZoom, enabled]);
};
