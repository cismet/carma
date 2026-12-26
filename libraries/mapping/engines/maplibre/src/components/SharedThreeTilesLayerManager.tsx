import { useEffect } from "react";

import { threeTilesRuntimeModule } from "../lib/runtime/integrations/tiles-runtime-loaders";
import { THREE_TILES_DEFAULT_REQUEST_CONCURRENCY } from "../lib/runtime/integrations/three-tiles-runtime-config";
import {
  notifySharedThreeSceneContentChanged,
  notifySharedThreeSceneRequestStateChanged,
  registerSharedThreeSceneRuntime,
} from "../lib/runtime/integrations/shared-three-scene-content-registry";
import { acquireSharedThreeScene } from "../lib/runtime/integrations/shared-three-scene-registry";
import type { ThreeTilesLayer } from "../lib/runtime/integrations/three-tiles-layer";
import { useLibreContext } from "../contexts/LibreContext";
import { useTilesRuntimeModule } from "../hooks/useTilesRuntimeModule";

const runtimeId = (name: string) =>
  `three-tiles-${name.replace(/[^a-zA-Z0-9_-]+/g, "-")}`;

export const SharedThreeTilesLayerManager = ({
  layers,
}: {
  layers: readonly ThreeTilesLayer[];
}) => {
  const { map } = useLibreContext();
  const layerKey = JSON.stringify(layers);
  const runtimeModule = useTilesRuntimeModule(
    threeTilesRuntimeModule,
    layers.length > 0
  );

  useEffect(() => {
    if (!map || layers.length === 0 || !runtimeModule) return;
    const { buildThreeTilesRuntime } = runtimeModule;

    const lease = acquireSharedThreeScene(map);
    const runtimeRegistrations = layers.map((layer) => {
      const center = map.getCenter();
      const origin = layer.origin ?? [center.lng, center.lat];
      const runtime = buildThreeTilesRuntime(
        runtimeId(layer.carmaLayerId ?? layer.name),
        layer.url,
        origin,
        {
          requestConcurrency:
            layer.requestConcurrency ?? THREE_TILES_DEFAULT_REQUEST_CONCURRENCY,
          cameraLocalMount: true,
          onContentChanged: (changedBounds, changedRoots) =>
            notifySharedThreeSceneContentChanged(map, {
              bounds: changedBounds,
              roots: changedRoots,
            }),
          onRequestStateChange: () =>
            notifySharedThreeSceneRequestStateChanged(map),
        }
      );
      runtime.appearance.setClayMaterial({
        color: layer.shader.color,
        roughness: layer.shader.roughness,
        metalness: layer.shader.metalness,
      });
      runtime.appearance.setWhiteShading(true);
      runtime.appearance.setOpacity(layer.opacity ?? 1);
      runtime.loading.setErrorTarget(layer.errorTarget ?? 8);
      lease.layer.addRuntime(runtime.scene);
      return {
        runtime,
        unregister: registerSharedThreeSceneRuntime(map, runtime.scene),
      };
    });

    return () => {
      for (const { runtime, unregister } of runtimeRegistrations) {
        // out of the layer before the notification, which reads its runtimes
        lease.layer.removeRuntime(runtime.scene.id);
        unregister();
      }
      lease.release();
    };
    // layerKey is the serializable lifecycle contract; depending on the array
    // identity would reload tiles after unrelated host rerenders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerKey, map, runtimeModule]);

  return null;
};
