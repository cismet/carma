import { useEffect } from "react";
import maplibregl from "maplibre-gl";
import { createPieChart } from "@carma-mapping/engines/maplibre";
import { CLUSTER_COLORS } from "./useLeerstandStyle";

export const useClusterPies = (map: maplibregl.Map | null, sourceId: string) => {
  useEffect(() => {
    if (!map) return;
    const cache = new Map<string, maplibregl.Marker>();
    let onScreen = new Map<string, maplibregl.Marker>();

    const update = () => {
      const next = new Map<string, maplibregl.Marker>();
      const features = map.getSource(sourceId)
        ? map.querySourceFeatures(sourceId)
        : [];
      for (const feature of features) {
        const props = feature.properties;
        if (!props.cluster || feature.geometry.type !== "Point") continue;
        const counts = CLUSTER_COLORS.map((c) => Number(props[c] ?? 0));
        const key = `${props.cluster_id}:${counts.join(",")}`;
        if (next.has(key)) continue;
        let marker = cache.get(key);
        if (!marker) {
          const element = createPieChart(
            Object.fromEntries(CLUSTER_COLORS.map((c, i) => [c, counts[i]])),
            CLUSTER_COLORS
          );
          element.style.pointerEvents = "none";
          marker = new maplibregl.Marker({ element });
          cache.set(key, marker);
        }
        marker.setLngLat(feature.geometry.coordinates as [number, number]);
        if (!onScreen.has(key)) marker.addTo(map);
        next.set(key, marker);
      }
      onScreen.forEach((marker, key) => {
        if (!next.has(key)) marker.remove();
      });
      onScreen = next;
    };

    const onData = (e: maplibregl.MapSourceDataEvent) => {
      if (e.sourceId === sourceId && e.isSourceLoaded) update();
    };
    map.on("sourcedata", onData);
    map.on("styledata", update);
    map.on("move", update);
    map.on("moveend", update);
    update();
    return () => {
      map.off("sourcedata", onData);
      map.off("styledata", update);
      map.off("move", update);
      map.off("moveend", update);
      onScreen.forEach((marker) => marker.remove());
    };
  }, [map, sourceId]);
};
