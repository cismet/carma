import { useEffect, useState } from "react";

import type { LazyModule } from "../lib/runtime/integrations/tiles-runtime-loaders";

/**
 * A lazily loaded runtime module for a layer manager: null until it has
 * arrived, then the module. The download starts only once `enabled` is true,
 * so a manager without a layer to draw never loads it.
 */
export const useTilesRuntimeModule = <M>(
  source: LazyModule<M>,
  enabled: boolean
): M | null => {
  const [module, setModule] = useState<M | null>(source.peek);

  useEffect(() => {
    if (module || !enabled) return;
    let live = true;
    source.load().then(
      (loaded) => {
        if (live) setModule(() => loaded);
      },
      (error: unknown) => {
        console.error("[tiles-runtime] loading the runtime failed", error);
      }
    );
    return () => {
      live = false;
    };
  }, [source, module, enabled]);

  return module;
};
