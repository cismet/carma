import {
  WUPP_MESH_2024,
  type TextureColorCorrection,
} from "@carma-commons/resources";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";

import { AERIAL_BACKGROUND_INDEX, HGK_TERRAIN_PROVIDER_URLS } from "./app.config";

/**
 * The 3D view of the flooding map: one MapLibre map with three.js layers, the
 * same styles geoportal 1.5 draws for its 3D backgrounds
 * (apps/shared/carma-twin/src/app/config/geoportalBackground.ts).
 */

/** LoD2 buildings of Geobasis NRW, the 3D variant of the geoportal's "Karte" */
const LOD2_3D_HELL_STYLE =
  "https://tiles.cismet.de/lod2_3d_hell/lod2-3d-hell.style.json";
/** the light base map the LoD2 buildings stand on in the geoportal */
const GRUNDKARTE_HELL_STYLE = "https://tiles.cismet.de/grundkarte_hell/style.json";
/** the 3D mesh of the 03/2024 flight, the 3D variant of the geoportal's "Luftbild" */
const MESH_2024_STYLE = "https://tiles.cismet.de/mesh2024_ktx2/style.json";

/** the geoportal's opacity for the LoD2 option */
const LOD2_OPACITY = 0.9;

export const LIBRE_MAP_BACKGROUND_COLOR = "#d8dde3";

/**
 * What the 3D view draws for a background of the info box: the aerial
 * background becomes the mesh, the two map backgrounds become LoD2 buildings
 * on the light base map, as in the geoportal.
 */
export const getLibre3dLayers = (selectedBackground: number): LibreLayer[] =>
  selectedBackground === AERIAL_BACKGROUND_INDEX
    ? [{ type: "vector", name: "mesh2024", style: MESH_2024_STYLE }]
    : [
        { type: "vector", name: "grundkarte-hell", style: GRUNDKARTE_HELL_STYLE },
        {
          type: "vector",
          name: "lod2",
          style: LOD2_3D_HELL_STYLE,
          opacity: LOD2_OPACITY,
        },
      ];

/** colour correction of the mesh, for its MeshX delivery whose style names none */
export const TILESET_COLOR_CORRECTIONS: Readonly<
  Record<string, TextureColorCorrection>
> = Object.fromEntries(
  [WUPP_MESH_2024.url, ...WUPP_MESH_2024.alternateUrls].map((url) => [
    url,
    WUPP_MESH_2024.colorCorrection,
  ])
);

/**
 * The tilt limit in 3D grows from the geoportal's 60° at MapLibre zoom 19
 * (20 in the url) to the 85° Cesium allowed at the closest zoom.
 */
export const LIBRE_TILT_RAMP = Object.freeze({ fromZoom: 19, maxPitch: 85 });

/** the tilt the 3D view eases to when it opens on a flat view */
export const LIBRE_ENTRY_PITCH = 60;

/** the tilt of the home view in 3D, as in the geoportal */
export const LIBRE_HOME_PITCH = 45;

/** the home view's zoom in MapLibre's 512 px tiles, near the Cesium home camera (200 m up) */
export const LIBRE_HOME_ZOOM = 17;

/** the model's water surface per scenario key of HGK_KEYS */
export const getFloodSurfaceUrl = (scenarioKey: string): string | undefined =>
  HGK_TERRAIN_PROVIDER_URLS[scenarioKey as keyof typeof HGK_TERRAIN_PROVIDER_URLS];
