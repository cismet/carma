import { useEffect, useState } from "react";

import { useLibreContext } from "@carma-mapping/contexts";
import type {
  BackgroundLayer,
  Layer,
  LayerStackEntry,
} from "@carma-mapping/layers";
import { isLayerGroup } from "@carma-mapping/layers";

import { areaLayerIds } from "../layer-lab/areaLayers";
import { readLayerPolygonPresentation } from "../layer-lab/layer3dConf";
import { useBackground3dOpacity } from "./libre/useBackground3dOpacity";

/**
 * Whether the layer colours the buildings standing on the 3D map. Undefined
 * where there is nothing to switch: outside that view (2D, mesh), for a layer
 * that paints no areas, and for one its style shows as glass bodies.
 */
export const useBuildingColour = (
  entry: LayerStackEntry | BackgroundLayer,
  isBackgroundLayer: boolean
): boolean | undefined => {
  const { map } = useLibreContext();
  const models3d = useBackground3dOpacity();
  const buildingsOnMap = models3d !== undefined && !models3d.coversBase;
  const layer =
    buildingsOnMap &&
    !isBackgroundLayer &&
    !isLayerGroup(entry as LayerStackEntry)
      ? (entry as Layer)
      : undefined;
  const layerId = layer?.id;
  const [paintsAreas, setPaintsAreas] = useState(false);

  useEffect(() => {
    if (!map || layerId === undefined) {
      setPaintsAreas(false);
      return;
    }
    // a switched-off layer has left the map: what it was seen to paint holds
    let seen = false;
    setPaintsAreas(false);
    const sync = () => {
      if (seen || !areaLayerIds(map).includes(layerId)) return;
      seen = true;
      setPaintsAreas(true);
    };
    sync();
    map.on("styledata", sync);
    return () => {
      map.off("styledata", sync);
    };
  }, [map, layerId]);

  if (!layer || !paintsAreas) return undefined;
  const { mode } = readLayerPolygonPresentation(layer, "lod2");
  return mode === "glass" ? undefined : mode === "colour";
};
