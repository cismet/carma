import { useEffect, useRef } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";
import type { Position } from "geojson";

import {
  createFootprintOutlineLayer,
  type FootprintOutlineLayer,
  type FootprintOutlineStyle,
} from "../footprint-outline-layer";
import type { AnimationConfig } from "../types";

/**
 * The ground outlines of the photos dropped onto the map, in yellow, one
 * layer each, the way the selected flight image's footprint is drawn: on
 * the terrain and over the mesh.
 */

const LAYER_ID_PREFIX = "carma-oblique-adhoc-footprint-";

export const ADHOC_FOOTPRINT_STYLE: FootprintOutlineStyle = {
  color: "#ffd400",
  width: 4,
  opacity: 1,
  fillOpacity: 0.18,
};

export type AdhocFootprint = { key: string; ring: Position[] };

export const useAdhocFootprintLayers = ({
  map,
  enabled,
  footprints,
  locked,
  fadeOut,
}: {
  map: MaplibreMap | null;
  enabled: boolean;
  footprints: readonly AdhocFootprint[];
  /** faded out while a preview covers the map */
  locked: boolean;
  fadeOut?: AnimationConfig;
}): void => {
  const layersRef = useRef(new Map<string, FootprintOutlineLayer>());
  const fadeOutRef = useRef(fadeOut);
  fadeOutRef.current = fadeOut;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;

  // one layer per footprint, made and dropped as the list changes
  useEffect(() => {
    const layers = layersRef.current;
    if (!map || !enabled) {
      layers.forEach((layer) => layer.destroy());
      layers.clear();
      return;
    }
    const wanted = new Set(footprints.map(({ key }) => key));
    layers.forEach((layer, key) => {
      if (wanted.has(key)) return;
      layer.destroy();
      layers.delete(key);
    });
    footprints.forEach(({ key, ring }, index) => {
      let layer = layers.get(key);
      if (!layer) {
        layer = createFootprintOutlineLayer(
          map,
          `${LAYER_ID_PREFIX}${index}-${Date.now()}`,
          ADHOC_FOOTPRINT_STYLE
        );
        layer.setLocked(lockedRef.current);
        layers.set(key, layer);
      }
      layer.setRing(ring);
    });
  }, [map, enabled, footprints]);

  useEffect(() => {
    layersRef.current.forEach((layer) =>
      layer.setLocked(locked, fadeOutRef.current)
    );
  }, [locked]);

  // the layers belong to one map
  useEffect(() => {
    const layers = layersRef.current;
    return () => {
      layers.forEach((layer) => layer.destroy());
      layers.clear();
    };
  }, [map]);
};
