import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import {
  useLibreContext,
  WUPPERTAL_PREVIEW_STYLE,
} from "@carma-mapping/engines/maplibre";
import { useClusterPies } from "../hooks/useClusterPies";
import { LEERSTAND_CLUSTER_SOURCE } from "../hooks/useLeerstandStyle";

const CENTER: [number, number] = [7.199918, 51.2725699];
const ZOOM = 13.5;

export const PreviewMap = () => {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const { mapStyle } = useLibreContext();

  useEffect(() => {
    if (!container.current) return;
    const instance = new maplibregl.Map({
      container: container.current,
      style: WUPPERTAL_PREVIEW_STYLE,
      center: CENTER,
      zoom: ZOOM,
      attributionControl: false,
      interactive: false,
    });
    setMap(instance);
    return () => {
      instance.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (map && mapStyle) map.setStyle(mapStyle);
  }, [map, mapStyle]);

  useClusterPies(map, LEERSTAND_CLUSTER_SOURCE, false);

  return <div ref={container} style={{ width: "100%", height: 300 }} />;
};
