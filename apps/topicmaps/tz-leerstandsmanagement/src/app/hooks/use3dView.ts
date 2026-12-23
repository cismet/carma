import { useCallback, useEffect, useState } from "react";
import type maplibregl from "maplibre-gl";
import type { LibreLayer } from "@carma-mapping/engines/maplibre";
import {
  WUPPERTAL_TERRAIN_SOURCE_ID,
  getTiles3dRuntimeHandles,
  subscribeTiles3dRuntimeHandles,
} from "@carma-mapping/engines/maplibre";

/** background key of the Luftbildkarte in App.tsx */
const AERIAL_BACKGROUND = "lbk";

/** the tilt the 3D view eases to, as in the geoportal */
const ENTRY_PITCH = 60;

/** tilt after this long even if a tile server hangs and the map never loads */
const MAX_LOAD_WAIT_MS = 4000;

/** colour of the map in 3D where nothing has drawn yet, as in the geoportal */
export const BACKGROUND_COLOR_3D = "#d8dde3";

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

/** the textured 3D mesh of the 2024 flight; it knows no single buildings */
const MESH_2024_LAYER: LibreLayer = {
  type: "vector",
  name: "mesh2024",
  style: "https://tiles.cismet.de/mesh2024/style.json",
};

/**
 * What 3D draws in place of the 2D background, as in geoportal 1.5: the mesh
 * for the Luftbildkarte, LoD2 on the light base map for the city maps. Under
 * the mesh LoD2 only answers the taps, see `useHiddenLod2`.
 */
export const get3dLayers = (selectedBackground: string): LibreLayer[] =>
  selectedBackground === AERIAL_BACKGROUND
    ? [MESH_2024_LAYER, LOD2_LAYER]
    : [GRUNDKARTE_HELL_LAYER, LOD2_LAYER];

/** LibreMap names the sources of a vector background "bg-<layer>::<source>" */
export const isBackgroundSource = (source: string) => source.startsWith("bg-");

/**
 * Hides the labels and icons of the 2D background, which MapLibre would draw
 * over the 3D buildings. Returns the cleanup that shows them again.
 */
const hideBackgroundLabels = (map: maplibregl.Map) => {
  const hidden = new Set<string>();
  const hide = () => {
    for (const id of map.getLayersOrder()) {
      const layer = map.getLayer(id);
      if (
        layer?.type !== "symbol" ||
        !isBackgroundSource(layer.source) ||
        map.getLayoutProperty(id, "visibility") === "none"
      )
        continue;
      map.setLayoutProperty(id, "visibility", "none");
      hidden.add(id);
    }
  };
  hide();
  // LibreMap sets a new style for the 3D layers, with the labels visible.
  // style.load fires within that call, so they are not drawn in between.
  map.on("style.load", hide);

  return () => {
    map.off("style.load", hide);
    for (const id of hidden) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible");
    }
  };
};

/** MapLibre reports exactly 0 until the terrain tile under the center is there */
const getKnownGround = (map: maplibregl.Map): number | undefined =>
  map.queryTerrainElevation(map.getCenter()) || undefined;

/**
 * MapLibre 5 stops putting the center on the ground after any easeTo over
 * terrain, even once the terrain is off and on again. The public way back,
 * `freezeElevation`, changes the zoom while terrain tiles are still loading.
 */
const followGround = (map: maplibregl.Map) => {
  (map as maplibregl.Map & { _elevationFreeze?: boolean })._elevationFreeze =
    false;
};

/**
 * Turns the terrain on and tilts the camera once the ground is loaded. Tilting
 * around a center at sea level would put a close camera inside the hill, where
 * nothing is drawn. Returns the cleanup.
 */
const enter3d = (map: maplibregl.Map, onDone: () => void) => {
  if (!map.getTerrain() && map.getSource(WUPPERTAL_TERRAIN_SOURCE_ID)) {
    map.setTerrain({ source: WUPPERTAL_TERRAIN_SOURCE_ID, exaggeration: 1 });
  }
  followGround(map);

  let overdue = false;
  const timer = window.setTimeout(() => {
    overdue = true;
    map.triggerRepaint();
  }, MAX_LOAD_WAIT_MS);
  const stopWaiting = () => {
    window.clearTimeout(timer);
    map.off("render", tryTilt);
    map.off("idle", tryTilt);
  };
  const onTilted = () => {
    followGround(map);
    map.once("idle", onDone);
  };
  const tryTilt = (event: { type: string }) => {
    if (map.isMoving() || (!map.loaded() && !overdue)) return;
    const ground = getKnownGround(map);
    // idle without a ground: the terrain did not load, tilt anyway
    if (ground === undefined && event.type !== "idle" && !overdue) return;
    stopWaiting();
    if (ground !== undefined) map.setCenterElevation(ground);
    map.once("moveend", onTilted);
    map.easeTo({ pitch: ENTRY_PITCH });
  };
  map.on("render", tryTilt);
  map.on("idle", tryTilt);
  map.triggerRepaint();

  return () => {
    stopWaiting();
    map.off("moveend", onTilted);
    map.off("idle", onDone);
  };
};

/**
 * Flattens the camera and waits until the 2D background under the 3D layers is
 * drawn, so removing them does not uncover an empty map. Returns the cleanup.
 */
const leave3d = (map: maplibregl.Map, onDone: () => void) => {
  // easeTo would end a running move itself, and its moveend would count as ours
  map.stop();
  // Left before the tilt began. An easeTo while the terrain is still loading
  // would push the camera out of the ground and change the zoom.
  if (map.getPitch() === 0 && map.getBearing() === 0) {
    onDone();
    return;
  }
  let timer: number | undefined;
  const onFlat = () => {
    timer = window.setTimeout(onDone, MAX_LOAD_WAIT_MS);
    map.once("idle", onDone);
  };
  map.once("moveend", onFlat);
  map.easeTo({ pitch: 0, bearing: 0 });

  return () => {
    window.clearTimeout(timer);
    map.off("moveend", onFlat);
    map.off("idle", onDone);
  };
};

/**
 * Turns the terrain off once the 2D layers are drawn: without it the camera
 * drops to sea level, into the 3D data still on the map. Returns the cleanup.
 */
const dropTerrain = (map: maplibregl.Map) => {
  if (!map.getTerrain()) return;
  const drop = () => {
    map.setTerrain(null);
  };
  map.once("idle", drop);
  return () => {
    map.off("idle", drop);
  };
};

/**
 * Hides LoD2 while the mesh is shown. Only `root.visible` will do: a tileset
 * hidden through `setVisible` answers no taps, and one at opacity 0 still cuts
 * holes into the mesh.
 */
const useHiddenLod2 = (
  map: maplibregl.Map | null,
  selectedBackground: string
) => {
  const hidden = selectedBackground === AERIAL_BACKGROUND;
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      for (const { scene } of getTiles3dRuntimeHandles(map)) {
        if (scene.id.includes("lod2")) scene.root.visible = !hidden;
      }
      map.triggerRepaint();
    };
    apply();
    return subscribeTiles3dRuntimeHandles(map, apply);
  }, [map, hidden]);
};

/**
 * The 3D view: terrain on and the camera tilted. The 3D data has heights above
 * sea level, so without terrain it would float about 200 m over Wuppertal.
 * While the view changes, `tilting` is set: the 2D background then stays under
 * the 3D layers so the map never goes blank.
 */
export const use3dView = (
  map: maplibregl.Map | null,
  selectedBackground: string
) => {
  useHiddenLod2(map, selectedBackground);
  const [phase, setPhase] = useState<"2d" | "entering" | "3d" | "leaving">(
    "2d"
  );

  useEffect(() => {
    if (!map) return;
    if (phase === "entering") return enter3d(map, () => setPhase("3d"));
    if (phase === "leaving") return leave3d(map, () => setPhase("2d"));
    if (phase === "2d") return dropTerrain(map);
  }, [map, phase]);

  const is3d = phase !== "2d";
  useEffect(() => {
    if (map && is3d) return hideBackgroundLabels(map);
  }, [map, is3d]);

  const toggle3d = useCallback(() => {
    if (!map) return;
    setPhase((current) => {
      if (current === "leaving") return current;
      return current === "2d" ? "entering" : "leaving";
    });
  }, [map]);

  return {
    is3d,
    tilting: phase === "entering" || phase === "leaving",
    toggle3d,
  };
};
