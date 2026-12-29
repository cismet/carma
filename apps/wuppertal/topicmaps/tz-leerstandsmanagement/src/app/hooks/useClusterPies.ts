import { useEffect, useMemo, useState } from "react";
import type maplibregl from "maplibre-gl";
import { useClusterMarkers } from "@carma-mapping/engines/maplibre";
import type { GeoJsonMetadata } from "@carma-mapping/engines/maplibre";
import { CLUSTER_COLORS } from "./useLeerstandStyle";

/**
 * Cluster pies through the library hook the stadtplan uses. That hook caches
 * a pie per cluster_id until it gets new metadata, but new data reuses cluster
 * ids with other counts. So the metadata is renewed each time new data of the
 * source has been drawn.
 */
export const useClusterPies = (
  map: maplibregl.Map | null,
  sourceId: string,
  interactive = true
) => {
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    if (!map) return;
    let pending = false;
    const onIdle = () => {
      pending = false;
      setDataVersion((v) => v + 1);
    };
    const onData = (e: maplibregl.MapSourceDataEvent) => {
      if (e.sourceId !== sourceId || e.sourceDataType !== "metadata") return;
      if (pending) return;
      pending = true;
      map.once("idle", onIdle);
    };
    map.on("sourcedata", onData);
    return () => {
      map.off("sourcedata", onData);
      map.off("idle", onIdle);
    };
  }, [map, sourceId]);

  const geoJsonMetadata = useMemo<GeoJsonMetadata[]>(
    () => [{ sourceId, uniqueColors: CLUSTER_COLORS }],
    // dataVersion only renews the array, which clears the hook's cache
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourceId, dataVersion]
  );

  useClusterMarkers({ map, geoJsonMetadata, interactive });
};
