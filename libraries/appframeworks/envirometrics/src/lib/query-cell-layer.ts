import type { LibreLayer } from "@carma-mapping/engines/maplibre";

import { webMercatorToLngLat } from "./feature-info";
import type { EnvirometricsConfig, EnvirometricsControlState } from "./types";

/** the cell size of the old map's default model raster, in metres */
const DEFAULT_PIXEL_SIZE = 1.613669350976827;

export const QUERY_CELL_LAYER_ID = "envirometrics-query-cell";

/**
 * The model cell that holds a point, in EPSG:3857 metres, as
 * [minX, minY, maxX, maxY]. Same arithmetic as the old map's
 * FeatureInfoLayerVisualization, including JavaScript's signed remainder.
 */
export const getQueryCellBounds = (
  position: [number, number],
  upperleftX = 0,
  upperleftY = 0,
  pixelsize = DEFAULT_PIXEL_SIZE
): [number, number, number, number] => {
  const half = pixelsize / 2;
  const [clickX, clickY] = position;
  const x = clickX - ((clickX - upperleftX) % pixelsize) + half;
  const y = clickY - ((clickY - upperleftY) % pixelsize) - half;
  return [x - half, y - half, x + half, y + half];
};

/**
 * The outline of the queried model cell as a MapLibre layer: a black line
 * and a 30 % black fill, as the old map drew it. Undefined without a query.
 */
export const getQueryCellLayer = (
  config: EnvirometricsConfig,
  state: EnvirometricsControlState
): LibreLayer | undefined => {
  if (config.hideMeasurements || !state.currentFeatureInfoPosition) {
    return undefined;
  }
  const [minX, minY, maxX, maxY] = getQueryCellBounds(
    state.currentFeatureInfoPosition,
    config.upperleftX,
    config.upperleftY,
    config.pixelsize
  );
  const ring = [
    webMercatorToLngLat(minX, minY),
    webMercatorToLngLat(maxX, minY),
    webMercatorToLngLat(maxX, maxY),
    webMercatorToLngLat(minX, maxY),
    webMercatorToLngLat(minX, minY),
  ];
  return {
    type: "vector",
    name: QUERY_CELL_LAYER_ID,
    carmaLayerId: QUERY_CELL_LAYER_ID,
    style: {
      version: 8,
      sources: {
        [QUERY_CELL_LAYER_ID]: {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "Polygon", coordinates: [ring] },
          },
        },
      },
      layers: [
        {
          id: `${QUERY_CELL_LAYER_ID}-fill`,
          type: "fill",
          source: QUERY_CELL_LAYER_ID,
          paint: { "fill-color": "#000000", "fill-opacity": 0.3 },
        },
        {
          id: `${QUERY_CELL_LAYER_ID}-line`,
          type: "line",
          source: QUERY_CELL_LAYER_ID,
          paint: { "line-color": "#000000", "line-width": 0.75 },
        },
      ],
    },
  };
};
