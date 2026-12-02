import type { Map as MaplibreMap } from "maplibre-gl";

import type { LibreLayer } from "@carma-mapping/core";

import { MAP_BACKGROUND_COLOR } from "../../config/app.config";

/**
 * The switch between the 2D and the 3D base map. Each base map has its own
 * tiles, so for a moment both are on the map: the one being left on top, the
 * one coming under it, loading unseen, and between them a cover in the map's
 * own background colour. The one on top looks exactly as it did over the
 * empty map, whatever its opacity, and once the one below has its tiles the
 * top one and the cover go in a single restyle.
 */

const COVER_NAME = "bg-libre3d-handover-cover";

export const handoverCoverLayer: LibreLayer = {
  type: "vector",
  name: COVER_NAME,
  style: {
    version: 8,
    sources: {},
    layers: [
      {
        id: "cover",
        type: "background",
        paint: { "background-color": MAP_BACKGROUND_COLOR },
      },
    ],
  },
};

/**
 * The 2D base map's layer id while both base maps are drawn. The 3D models
 * read their opacity from the first layer that shares the background's id
 * (see LibreMap), and that has to stay the 3D base map, which lies above the
 * 2D one on the way back.
 */
export const handover2dBaseId = (backgroundId: string) =>
  `${backgroundId}::libre3d-handover-2d`;

/** The cover is in the applied style, i.e. both base maps are on the map. */
export const isHandoverCoverDrawn = (map: MaplibreMap) =>
  map
    .getLayersOrder()
    .some(
      (id) =>
        (map.getLayer(id)?.metadata as Record<string, unknown> | undefined)?.[
          "layer-id"
        ] === COVER_NAME
    );
