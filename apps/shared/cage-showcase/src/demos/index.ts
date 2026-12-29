import { lazy, type ComponentType, type LazyExoticComponent } from "react";

/**
 * Live demos by item id. Lazy, so maplibre and the cage code load only once a
 * demo scrolls into view, and each demo becomes its own chunk.
 */
export const liveDemos: Partial<
  Record<string, LazyExoticComponent<ComponentType>>
> = {
  "flow-2d": lazy(() => import("./FlowDemo2d")),
  "flow-volume": lazy(() => import("./FlowDemoVolume")),
  "wms-blend": lazy(() => import("./WmsBlendDemo")),
};
