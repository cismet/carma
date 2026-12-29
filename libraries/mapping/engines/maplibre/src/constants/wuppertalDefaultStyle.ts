import type { StyleSpecification } from "maplibre-gl";

import {
  NRW_DGM1_DHHN2016_TERRARIUM_TERRAIN,
  rasterDemTerrainTileUrl,
  type RasterDemTerrainResource,
} from "@carma-commons/resources";

import { slugifyUrl } from "../utils/styleComposer";
import { withRetryTileProtocol } from "../utils/retryTileProtocol";
/**
 * Configuration for creating a city-specific MapLibre default style.
 * Other cities can define their own config and use createDefaultStyle().
 */
export interface CityMapConfig {
  /** Terrain DEM source configuration (optional - not all cities have terrain data) */
  terrain?: RasterDemTerrainResource;
  /** Base map raster tile source */
  baseMap: {
    url: string;
    tileSize?: number;
    opacity?: number;
  };
}

/**
 * Factory function to create a default MapLibre style for any city.
 *
 * @example
 * // For a new city:
 * const COLOGNE_CONFIG: CityMapConfig = {
 *   baseMap: {
 *     url: "https://example.com/cologne-tiles/{z}/{x}/{y}.png",
 *     tileSize: 256,
 *   },
 * };
 * const COLOGNE_DEFAULT_STYLE = createDefaultStyle(COLOGNE_CONFIG);
 */
/** Terrain DEM sources for a city config (slugified URL as ID), empty when the
 * city has no terrain data. Renders nothing on its own; it only feeds
 * map.setTerrain, so it is safe to include in any style. */
export function createTerrainSources(
  config: CityMapConfig
): StyleSpecification["sources"] {
  if (!config.terrain) {
    return {};
  }
  return {
    [config.terrain.id || slugifyUrl(config.terrain.url)]: {
      type: "raster-dem",
      // A DEM tile that drops out leaves the terrain flat there for good;
      // fetch it through the retrying protocol instead.
      tiles: [withRetryTileProtocol(rasterDemTerrainTileUrl(config.terrain))],
      tileSize: config.terrain.tileSize,
      minzoom: config.terrain.minzoom,
      maxzoom: config.terrain.maxzoom,
      encoding: config.terrain.encoding,
      bounds: [...config.terrain.bounds],
      ...(config.terrain.attribution
        ? { attribution: config.terrain.attribution }
        : {}),
    },
  };
}

export function createDefaultStyle(config: CityMapConfig): StyleSpecification {
  const sources: StyleSpecification["sources"] = {
    ...createTerrainSources(config),
  };
  const layers: StyleSpecification["layers"] = [];

  // Add base map source
  sources["source-basemap"] = {
    type: "raster",
    tiles: [config.baseMap.url],
    tileSize: config.baseMap.tileSize ?? 256,
  };

  // Add base map layer
  layers.push({
    id: "layer-basemap",
    type: "raster",
    source: "source-basemap",
    paint: {
      "raster-opacity": config.baseMap.opacity ?? 0.9,
    },
  });

  return {
    version: 8,
    sources,
    layers,
  };
}

/**
 * Factory function to create a preview style (without terrain) for any city.
 */
export function createPreviewStyle(config: CityMapConfig): StyleSpecification {
  return {
    version: 8,
    sources: {
      "source-basemap": {
        type: "raster",
        tiles: [config.baseMap.url],
        tileSize: config.baseMap.tileSize ?? 256,
      },
    },
    layers: [
      {
        id: "layer-basemap",
        type: "raster",
        source: "source-basemap",
        paint: {
          "raster-opacity": config.baseMap.opacity ?? 0.9,
        },
      },
    ],
  };
}

// =============================================================================
// Wuppertal-specific configuration
// =============================================================================

export const WUPPERTAL_CONFIG: CityMapConfig = {
  terrain: NRW_DGM1_DHHN2016_TERRARIUM_TERRAIN,
  baseMap: {
    url: "https://geodaten.metropoleruhr.de/spw2?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=spw2_light&STYLE=default&FORMAT=image/png&TILEMATRIXSET=webmercator_hq&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
    tileSize: 256,
    opacity: 0.9,
  },
};

export const WUPPERTAL_TERRAIN_SOURCE_ID = WUPPERTAL_CONFIG.terrain!.id;

/** Default MapLibre style for Wuppertal (includes terrain source) */
export const WUPPERTAL_DEFAULT_STYLE = createDefaultStyle(WUPPERTAL_CONFIG);

/** Preview style for Wuppertal (no terrain, full opacity) */
export const WUPPERTAL_PREVIEW_STYLE = createPreviewStyle({
  ...WUPPERTAL_CONFIG,
  baseMap: { ...WUPPERTAL_CONFIG.baseMap, opacity: 1.0 },
});

// =============================================================================
// The city of this page
// =============================================================================

let cityMapConfig: CityMapConfig = WUPPERTAL_CONFIG;
let cityDefaultStyle: StyleSpecification = WUPPERTAL_DEFAULT_STYLE;
let cityPreviewStyle: StyleSpecification = WUPPERTAL_PREVIEW_STYLE;

/**
 * Source id of the ground terrain, the same in every city: addons and controls
 * name it, so only what is behind it changes.
 */
export const CITY_TERRAIN_SOURCE_ID = WUPPERTAL_TERRAIN_SOURCE_ID;

/**
 * Replaces Wuppertal as the city whose terrain and base map every map of this
 * page falls back to. Call it once, before the first map is created.
 */
export const setCityMapConfig = (config: CityMapConfig): void => {
  cityMapConfig = config.terrain
    ? { ...config, terrain: { ...config.terrain, id: CITY_TERRAIN_SOURCE_ID } }
    : config;
  cityDefaultStyle = createDefaultStyle(cityMapConfig);
  cityPreviewStyle = createPreviewStyle({
    ...cityMapConfig,
    baseMap: { ...cityMapConfig.baseMap, opacity: 1.0 },
  });
};

export const getCityMapConfig = (): CityMapConfig => cityMapConfig;

/** what a map draws that was given no background (includes the terrain) */
export const getCityDefaultStyle = (): StyleSpecification => cityDefaultStyle;

/** the same for small preview maps: no terrain, full opacity */
export const getCityPreviewStyle = (): StyleSpecification => cityPreviewStyle;
