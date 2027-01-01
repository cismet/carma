import {
  WUPP_MESH_2024,
  type TextureColorCorrection,
} from "@carma-commons/resources";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";

import type { EnvirometricsTiltRamp } from "./envirometrics-3d";

/**
 * The 3D view of the Wuppertal envirometrics maps: one MapLibre map with
 * three.js layers, the styles geoportal 1.5 draws for its 3D backgrounds
 * (apps/shared/carma-twin/src/app/config/geoportalBackground.ts).
 *
 * The floodingmap still keeps its own copy in its `config/libre.config.ts`.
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

/** what shows where no style draws, e.g. the sky beyond the terrain */
export const WUPPERTAL_3D_BACKGROUND_COLOR = "#d8dde3";

/**
 * What the 3D view draws for a background of the info box: the aerial
 * background becomes the mesh, every other background LoD2 buildings on the
 * light base map, as in the geoportal.
 */
export const getWuppertal3dLayers = (
  selectedBackground: number,
  aerialBackgroundIndex: number
): LibreLayer[] =>
  selectedBackground === aerialBackgroundIndex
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
export const WUPPERTAL_TILESET_COLOR_CORRECTIONS: Readonly<
  Record<string, TextureColorCorrection>
> = Object.fromEntries(
  [WUPP_MESH_2024.url, ...WUPP_MESH_2024.alternateUrls].map((url) => [
    url,
    WUPP_MESH_2024.colorCorrection,
  ])
);

/**
 * The tilt limit in 3D grows from the geoportal's 60° at MapLibre zoom 19
 * (20 in the url) to 85° at the closest zoom, the floodingmap's values.
 */
export const WUPPERTAL_3D_TILT_RAMP: EnvirometricsTiltRamp = Object.freeze({
  fromZoom: 19,
  maxPitch: 85,
});

/** the tilt of the home view in 3D, as in the geoportal */
export const WUPPERTAL_3D_HOME_PITCH = 45;
