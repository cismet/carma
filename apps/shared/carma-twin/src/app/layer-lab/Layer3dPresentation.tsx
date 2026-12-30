// Style settings under carmaConf["3d"] choose how each catalog layer appears.
// Point icons default to raised street signs. Polygon colours cover the mesh
// and stay on the ground in LoD2 unless the style requests another mode.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import type { LayerSpecification, Map as MaplibreMap } from "maplibre-gl";
import { useAddonState } from "@carma-mapping/addons";
import { useLibreContext, useMapSelection } from "@carma-mapping/contexts";
import {
  acquireSharedThreeScene,
  registerClickHitProvider,
  registerGazetteerMarkerRenderer,
  getSharedThreeBaseMode,
} from "@carma-mapping/engines/maplibre";

import { useCatalogDataOptional } from "@carma-mapping/layers";
import { createPointPins, DEFAULT_PIN_SETTINGS } from "./pointPins";
import { renderGazetteerDrop } from "./gazetteerDrop";
import type { PinHit } from "./pointPicking";
import { polygonTargets } from "./polygonSelection";
import { getLayers, getSelectedLayer } from "../store/slices/mapping";
import { areaLayerIds, layerIdOf } from "./areaLayers";
import { LAB_FEED_METADATA_KEY, createAreaGlass } from "./areaGlass";
import {
  MAX_REACH_M,
  createFootprintPicture,
  isCatalogPictureLayer,
} from "./footprintPicture";
import {
  readLayerPolygonPresentation,
  readPointPresentation,
  type PointPresentation,
  type BaseMode,
  type PolygonMode,
  type PolygonPresentation,
} from "./layer3dConf";

type MeshHiddenHook = {
  meshHidden: (layer: {
    type?: string;
    metadata?: Record<string, unknown>;
    paint?: Record<string, unknown>;
  }) => boolean | undefined;
};

type DrapeUniforms = {
  fullColour: { value: number };
  fullColourShading: { value: number };
  fullColourMono: { value: number };
};

const readDrape = (): DrapeUniforms | undefined =>
  (globalThis as { __carmaLabDrape?: DrapeUniforms }).__carmaLabDrape;

// re-runs the mesh drape policy (meshHidden) on the current style
const ensureMeshPolicy = (map: MaplibreMap) => {
  (map as unknown as { __carmaLabEnsure?: () => void }).__carmaLabEnsure?.();
  map.triggerRepaint();
};

// LoD2: how far out the coarse far picture reaches from below the camera
const LOD2_FAR_REACH_M = 12000;

const firstWithMode = (
  presentations: Map<string, PolygonPresentation>,
  mode: PolygonMode
) => [...presentations.values()].find((entry) => entry.mode === mode);

export const Layer3dPresentation = () => {
  const { map } = useLibreContext();
  const [shadowSimulation] = useAddonState("shadowSimulation");
  const shadowsEnabled = shadowSimulation?.enabled ?? false;
  const layers = useSelector(getLayers);
  const infoBarLayerId = useSelector(getSelectedLayer)?.id;
  const catalog = useCatalogDataOptional();
  const { selectedFeatureId, selectionVersion } = useMapSelection();
  const picturesRef = useRef<ReturnType<typeof createFootprintPicture>[]>([]);
  const [base, setBase] = useState<BaseMode | null>(null);
  const [areaKey, setAreaKey] = useState("[]");

  const presentations = useMemo(() => {
    const result = new Map<string, PolygonPresentation>();
    if (!base) return result;
    const withAreas = new Set(JSON.parse(areaKey) as string[]);
    for (const layer of layers) {
      const presentation = readLayerPolygonPresentation(layer, base);
      // Colour is for areas. Lines and symbols lie on the ground as the map
      // draws them, with arrows, labels and selection.
      if (presentation.mode === "colour" && !withAreas.has(layer.id)) {
        presentation.mode = "ground";
      }
      result.set(layer.id, presentation);
    }
    return result;
  }, [layers, base, areaKey]);
  const presentationsRef = useRef(presentations);
  presentationsRef.current = presentations;

  const modeOf = (id: string | undefined): PolygonMode | undefined =>
    id === undefined ? undefined : presentationsRef.current.get(id)?.mode;

  const colour = firstWithMode(presentations, "colour")?.colour;
  const glass = firstWithMode(presentations, "glass")?.glass;
  const hasColour = colour !== undefined;
  // The open info bar offers to colour the buildings: load that layer's
  // picture now, so the button only has to show it.
  const preparedId =
    base === "lod2" &&
    infoBarLayerId !== undefined &&
    presentations.get(infoBarLayerId)?.mode === "ground" &&
    (JSON.parse(areaKey) as string[]).includes(infoBarLayerId)
      ? infoBarLayerId
      : undefined;
  const preparedIdRef = useRef(preparedId);
  preparedIdRef.current = preparedId;
  const hasPicture = hasColour || preparedId !== undefined;
  const hasGlass = glass !== undefined;
  const glassKey = glass ? JSON.stringify(glass) : "";

  // base mode, and the MapLibre pass painted onto the mesh whenever a mesh
  // provides the ground (opt-in in the engine)
  useEffect(() => {
    if (!map) return;
    let lease: ReturnType<typeof acquireSharedThreeScene> | null = null;
    const sync = () => {
      const next = getSharedThreeBaseMode(map);
      setBase(next);
      setAreaKey(JSON.stringify(areaLayerIds(map)));
      const want = next === "mesh";
      if (want && !lease) {
        lease = acquireSharedThreeScene(map, { mapStylePresentation: true });
        lease.setPointLabelOverlayVisible(true);
      } else if (!want && lease) {
        lease.release();
        lease = null;
      }
    };
    sync();
    map.on("styledata", sync);
    map.on("idle", sync);
    return () => {
      map.off("styledata", sync);
      map.off("idle", sync);
      lease?.release();
    };
  }, [map]);

  // which layers the mesh drape keeps: glass layers leave it, labels included
  useEffect(() => {
    if (!map) return;
    const hook: MeshHiddenHook = {
      // undefined: the mesh's own policy; false: keep it in the drape
      meshHidden: (layer) => {
        // the glass bodies' transparent feed layer stays, so its tiles load
        if (layer.metadata?.[LAB_FEED_METADATA_KEY]) return false;
        const mode = modeOf(layerIdOf(layer));
        if (mode === undefined) return undefined;
        if (layer.type === "symbol") return mode === "glass" ? true : undefined;
        return mode === "glass";
      },
    };
    const global = globalThis as { __carmaLayerLab?: MeshHiddenHook };
    global.__carmaLayerLab = hook;
    ensureMeshPolicy(map);
    return () => {
      if (global.__carmaLayerLab === hook) delete global.__carmaLayerLab;
      ensureMeshPolicy(map);
    };
    // modeOf reads the ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    if (!map) return;
    ensureMeshPolicy(map);
    // a layer switched between colour and ground leaves the map's style as it is
    for (const picture of picturesRef.current) picture.refresh();
  }, [map, presentations, preparedId]);

  // Share an overlay between catalog layers with identical presentation.
  // Keep the key stable across unrelated Redux and catalog updates.
  const pointGroups = useMemo(() => {
    const groups = new Map<
      string,
      { settings: PointPresentation & { shadows: boolean }; ids: string[] }
    >();
    if (!base) return [];
    for (const layer of layers) {
      if (layer.visible === false || !catalog?.catalogItems.has(layer.id))
        continue;
      if (presentations.get(layer.id)?.mode === "glass") continue;
      const presentation = readPointPresentation(layer.conf, base);
      if (!presentation) continue;
      const settings = {
        ...presentation,
        shadows: shadowsEnabled && presentation.form === "bubble",
      };
      const key = JSON.stringify(settings);
      const group = groups.get(key) ?? { settings, ids: [] };
      group.ids.push(layer.id);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [base, layers, catalog?.catalogItems, presentations, shadowsEnabled]);
  // Register before glass and keep that order when pin groups change.
  const pinOverlays = useRef<ReturnType<typeof createPointPins>[]>([]);
  useEffect(() => {
    if (!map || !base) return;
    return registerClickHitProvider(map, (point) => {
      let nearest: PinHit | undefined;
      for (const pins of pinOverlays.current) {
        const hit = pins.pick(point);
        if (hit && (!nearest || hit.depth < nearest.depth)) nearest = hit;
      }
      return nearest ? [nearest.feature] : null;
    });
  }, [map, base]);

  useEffect(() => {
    if (!map || !base) return;
    return registerGazetteerMarkerRenderer(map, (marker, glyph) =>
      renderGazetteerDrop(map, marker, glyph, shadowsEnabled)
    );
  }, [map, base, shadowsEnabled]);

  const pointKey = JSON.stringify(pointGroups);
  useEffect(() => {
    if (!map || !base) return;
    const overlays = pointGroups.map(({ settings, ids }, index) => {
      const included = new Set(ids);
      const pins = createPointPins(map, {
        id: `carma-point-pins-${index}`,
        isCatalogLayer: (id) => included.has(id),
      });
      pins.setSettings({ ...DEFAULT_PIN_SETTINGS, ...settings });
      pins.setActive(true);
      return pins;
    });
    pinOverlays.current = overlays;
    return () => {
      pinOverlays.current = [];
      for (const pins of overlays) pins.dispose();
    };
    // pointKey represents the layer ids and resolved settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, base, pointKey]);

  useEffect(() => {
    for (const pins of pinOverlays.current) {
      pins.setSelection(selectedFeatureId ? [selectedFeatureId] : []);
    }
  }, [map, base, pointKey, selectedFeatureId, selectionVersion]);

  // Einfärben: top-down pictures of the colour layers, so colour reaches past
  // the screen edges: a sharp one up front and a coarse one farther out
  useEffect(() => {
    if (!map || !base || !hasPicture) return;
    const includeLayer = (layer: LayerSpecification) =>
      isCatalogPictureLayer(layer) && modeOf(layerIdOf(layer)) === "colour";
    const prepareLayer = (layer: LayerSpecification) =>
      isCatalogPictureLayer(layer) &&
      preparedIdRef.current !== undefined &&
      layerIdOf(layer) === preparedIdRef.current;
    const pictures =
      base === "lod2"
        ? [
            createFootprintPicture(map, {
              includeLayer,
              prepareLayer,
              margin: 1.4,
              refreshWhileMoving: true,
            }),
            createFootprintPicture(map, {
              includeLayer,
              prepareLayer,
              slot: "footprintFar",
              maxReachM: LOD2_FAR_REACH_M,
              beyondReachM: MAX_REACH_M,
              sizeCssPx: 4096,
              pixelRatio: 1,
              ignoreZoomRange: true,
              margin: 1.3,
              refreshWhileMoving: true,
            }),
            createFootprintPicture(map, {
              includeLayer,
              prepareLayer,
              slot: "footprintFront",
              foreground: true,
              margin: 1.2,
            }),
          ]
        : [
            createFootprintPicture(map, {
              includeLayer,
              foreground: true,
              margin: 1.2,
            }),
            createFootprintPicture(map, {
              includeLayer,
              slot: "footprintFar",
            }),
          ];
    picturesRef.current = pictures;
    for (const picture of pictures) picture.setActive(true);
    return () => {
      picturesRef.current = [];
      for (const picture of pictures) picture.dispose();
      map.triggerRepaint();
    };
    // modeOf reads the ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, base, hasPicture]);

  useEffect(() => {
    if (!map || !base || !hasColour) return;
    const drape = readDrape();
    if (drape) drape.fullColour.value = 1;
    map.triggerRepaint();
    return () => {
      const current = readDrape();
      if (current) current.fullColour.value = 0;
      map.triggerRepaint();
    };
  }, [map, base, hasColour]);

  useEffect(() => {
    const drape = readDrape();
    if (!map || !drape || !colour) return;
    drape.fullColourShading.value = colour.shading;
    drape.fullColourMono.value = colour.monochrome ? 1 : 0;
    map.triggerRepaint();
  }, [map, colour?.shading, colour?.monochrome]);

  // Glaskörper: every area of the glass layers stands as a glass body in the
  // colour its own style paints it with
  const glassRef = useRef<ReturnType<typeof createAreaGlass> | null>(null);
  useEffect(() => {
    if (!map || !base || !hasGlass) return;
    const bodies = createAreaGlass(map, {
      isCatalogLayer: (id) => modeOf(id) === "glass",
    });
    glassRef.current = bodies;
    bodies.setActive(true);
    ensureMeshPolicy(map);
    return () => {
      bodies.dispose();
      glassRef.current = null;
      ensureMeshPolicy(map);
    };
    // modeOf reads the ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, base, hasGlass]);

  useEffect(() => {
    if (glass) glassRef.current?.setSettings(glass);
    // glassKey stands for the settings' content
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glassKey, hasGlass, base]);

  useEffect(() => {
    if (!map || !base || (!hasPicture && !hasGlass)) return;
    const frame = requestAnimationFrame(() => {
      const selection = polygonTargets(map, selectedFeatureId);
      for (const picture of picturesRef.current)
        picture.setSelection(selection);
      glassRef.current?.setSelection(selection);
    });
    return () => cancelAnimationFrame(frame);
  }, [map, base, hasPicture, hasGlass, selectedFeatureId, selectionVersion]);

  // LoD2 + Glaskörper: the glass layers' own flat paint leaves the map while
  // the bodies stand; each layer gets its own visibility back afterwards
  useEffect(() => {
    if (!map || base !== "lod2" || !hasGlass) return;
    const saved = new Map<string, unknown>();
    const isHidden = (layer: { id: string; metadata?: unknown }) => {
      if (layer.id.startsWith("carma-")) return false;
      const metadata = layer.metadata as Record<string, unknown> | undefined;
      if (metadata?.[LAB_FEED_METADATA_KEY]) return false;
      // stand-ins of 3D layers (tree dots) switch the 3D objects too
      const carmaConf = metadata?.["carmaConf"] as
        | { "3d"?: { skipIn2D?: unknown } }
        | undefined;
      if (carmaConf?.["3d"]?.skipIn2D === true) return false;
      return modeOf(layerIdOf(layer)) === "glass";
    };
    const restore = () => {
      for (const [id, visibility] of saved) {
        if (!map.getLayer(id)) continue;
        // only when it differs: every change fires styledata again
        if (map.getLayoutProperty(id, "visibility") !== visibility) {
          map.setLayoutProperty(id, "visibility", visibility ?? null);
        }
      }
      saved.clear();
    };
    const sync = () => {
      for (const layer of map.getStyle()?.layers ?? []) {
        if (!isHidden(layer)) continue;
        const visibility: unknown = map.getLayoutProperty(
          layer.id,
          "visibility"
        );
        if (!saved.has(layer.id)) saved.set(layer.id, visibility);
        if (visibility !== "none") {
          map.setLayoutProperty(layer.id, "visibility", "none");
        }
      }
    };
    sync();
    map.on("styledata", sync);
    return () => {
      map.off("styledata", sync);
      restore();
    };
    // modeOf reads the ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, base, hasGlass, presentations]);

  return null;
};

export default Layer3dPresentation;
