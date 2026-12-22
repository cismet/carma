import { useCallback, useState } from "react";
import type maplibregl from "maplibre-gl";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";
import { WUPPERTAL_TERRAIN_SOURCE_ID } from "@carma-mapping/engines/maplibre";

/** LoD2 buildings of Geobasis NRW, the 3D buildings of the geoportal */
const LOD2_3D_HELL_STYLE =
  "https://tiles.cismet.de/lod2_3d_hell/lod2-3d-hell.style.json";

/** the geoportal's opacity for the LoD2 buildings */
const LOD2_OPACITY = 0.9;

/** the tilt the 3D view eases to, as in the geoportal */
const ENTRY_PITCH = 60;

export const LOD2_LAYER: LibreLayer = {
  type: "vector",
  name: "lod2",
  style: LOD2_3D_HELL_STYLE,
  opacity: LOD2_OPACITY,
};

/**
 * The 3D view: LoD2 buildings on the selected background, terrain on and the
 * camera tilted. The LoD2 heights are above sea level, so without terrain the
 * buildings would float about 200 m over Wuppertal.
 */
export const use3dView = (map: maplibregl.Map | null) => {
  const [is3d, setIs3d] = useState(false);

  const toggle3d = useCallback(() => {
    if (!map) return;
    if (!is3d) {
      if (map.getSource(WUPPERTAL_TERRAIN_SOURCE_ID)) {
        map.setTerrain({
          source: WUPPERTAL_TERRAIN_SOURCE_ID,
          exaggeration: 1,
        });
      }
      setIs3d(true);
      map.easeTo({ pitch: ENTRY_PITCH });
      return;
    }
    // the buildings stay until the camera is flat, so they do not vanish mid-tilt
    map.once("moveend", () => {
      map.setTerrain(null);
      setIs3d(false);
    });
    map.easeTo({ pitch: 0, bearing: 0 });
  }, [map, is3d]);

  return { is3d, toggle3d };
};
