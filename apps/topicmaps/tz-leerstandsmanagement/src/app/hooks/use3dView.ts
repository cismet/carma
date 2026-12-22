import { useCallback, useState } from "react";
import type maplibregl from "maplibre-gl";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";
import { WUPPERTAL_TERRAIN_SOURCE_ID } from "@carma-mapping/engines/maplibre";

/** background key of the Luftbildkarte in App.tsx */
const AERIAL_BACKGROUND = "lbk";

/** the tilt the 3D view eases to, as in the geoportal */
const ENTRY_PITCH = 60;

/** the light base map the LoD2 buildings stand on in the geoportal */
const GRUNDKARTE_HELL_LAYER: LibreLayer = {
  type: "vector",
  name: "grundkarte-hell",
  style: "https://tiles.cismet.de/grundkarte_hell/style.json",
};

/** LoD2 buildings of Geobasis NRW, at the geoportal's opacity */
const LOD2_LAYER: LibreLayer = {
  type: "vector",
  name: "lod2",
  style: "https://tiles.cismet.de/lod2_3d_hell/lod2-3d-hell.style.json",
  opacity: 0.9,
};

/** the textured 3D mesh of the 2024 flight; it cannot be tapped */
const MESH_2024_LAYER: LibreLayer = {
  type: "vector",
  name: "mesh2024",
  style: "https://tiles.cismet.de/mesh2024/style.json",
};

/**
 * What 3D draws in place of the 2D background, as in geoportal 1.5: the mesh
 * for the Luftbildkarte, LoD2 on the light base map for the city maps.
 */
export const get3dLayers = (selectedBackground: string): LibreLayer[] =>
  selectedBackground === AERIAL_BACKGROUND
    ? [MESH_2024_LAYER]
    : [GRUNDKARTE_HELL_LAYER, LOD2_LAYER];

/**
 * The 3D view: terrain on and the camera tilted. The 3D data has heights above
 * sea level, so without terrain it would float about 200 m over Wuppertal.
 * While the camera tilts in or out, `tilting` is set: the 2D background then
 * stays under the 3D layers so the map never goes blank.
 */
export const use3dView = (map: maplibregl.Map | null) => {
  const [is3d, setIs3d] = useState(false);
  const [tilting, setTilting] = useState(false);

  const toggle3d = useCallback(() => {
    if (!map || tilting) return;
    setTilting(true);
    if (!is3d) {
      if (map.getSource(WUPPERTAL_TERRAIN_SOURCE_ID)) {
        map.setTerrain({
          source: WUPPERTAL_TERRAIN_SOURCE_ID,
          exaggeration: 1,
        });
      }
      setIs3d(true);
      map.once("moveend", () => setTilting(false));
      map.easeTo({ pitch: ENTRY_PITCH });
      return;
    }
    map.once("moveend", () => {
      map.setTerrain(null);
      setIs3d(false);
      setTilting(false);
    });
    map.easeTo({ pitch: 0, bearing: 0 });
  }, [map, is3d, tilting]);

  return { is3d, tilting, toggle3d };
};
