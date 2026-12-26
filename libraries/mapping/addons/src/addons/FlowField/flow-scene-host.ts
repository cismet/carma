import { Group } from "three";
import type { Map as MapLibreMap } from "maplibre-gl";

import {
  acquireSharedThreeScene,
  type SharedThreeSceneRuntime,
} from "@carma-mapping/engines/maplibre";

import type { FlowSceneDraw } from "../../lib/caged-addons";
import { sceneShowThrough } from "./scene-show-through";

/**
 * Where cage's webgl flow layer draws when carma hosts it: inside the shared
 * three.js scene's frame.
 *
 * A custom layer of its own cannot do it. The shared scene layer ends its
 * frame by clearing the depth buffer, so that the style's labels above it are
 * not hidden by the scene, and a layer drawn after that finds no building to
 * be hidden behind. An overlay runtime is drawn before the clear, into the
 * depth the scene has just written, which is the depth the particles are
 * tested against.
 *
 * The runtime brings nothing into the scene: its root is an empty group, and
 * the drawing is cage's raw GL on the map's context.
 *
 * That depth holds a translucent tileset at full strength, so cage is told
 * every frame how much of a covered particle is to show: see
 * `scene-show-through.ts`.
 */

let nextId = 0;

/** `attach` for cage's webgl flow layer: draw from the shared scene's overlay pass. */
export const attachToSharedScene =
  (map: MapLibreMap) =>
  (draw: FlowSceneDraw): (() => void) => {
    const lease = acquireSharedThreeScene(map);
    const root = new Group();
    root.name = "flow-field-particles";
    root.matrixAutoUpdate = false;
    const centre = map.getCenter();
    const runtime: SharedThreeSceneRuntime = {
      id: `flow-field-particles-${String(++nextId)}`,
      originLngLat: [centre.lng, centre.lat],
      root,
      providesTerrain: false,
      receivesMapStyleTexture: false,
      renderAsOverlay: true,
      update: () => undefined,
      renderOverlay: (renderer) => {
        draw(
          renderer.getContext(),
          sceneShowThrough(lease.layer.getRuntimes())
        );
        // raw GL behind three's back: its state cache has to start over
        renderer.resetState();
      },
      dispose: () => undefined,
    };
    lease.layer.addRuntime(runtime);
    return () => {
      lease.layer.removeRuntime(runtime.id);
      lease.release();
      map.triggerRepaint();
    };
  };
