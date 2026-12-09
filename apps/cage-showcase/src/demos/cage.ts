import type { Map as MapLibreMap } from "maplibre-gl";

/**
 * The caged implementations the demos run.
 *
 * Through `import.meta.glob` rather than `@carma-cage/*`, the same way
 * `@carma-mapping/addons` reaches cage (`lib/caged-addons.ts`): a checkout
 * without cage credentials then still builds, and the demos say that cage is
 * missing instead of the build failing. The types are the subset the demos
 * use, matched structurally against cage.
 */

export type FlowVolumeOptions = {
  url: string;
  heightColors?: string[];
  minHeightM?: number;
  maxHeightM?: number;
  colorBy?: "height" | "speed";
  speedColors?: string[];
  maxSpeedMps?: number;
};

export type FlowLayerOptions = {
  map: MapLibreMap;
  service?: string;
  scenario: string;
  layerPostfix?: string;
  uvCorrection?: { u: number; v: number };
  minZoom?: number;
  preload?: { u: string; v: string };
  altitudeM?: number;
  renderer?: "canvas" | "webgl";
  params?: { color?: string };
  volume?: FlowVolumeOptions;
  onActiveChange?: (active: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
  onError?: (error: unknown) => void;
};

export type FlowLayerHandle = {
  setVisible: (visible: boolean) => void;
  destroy: () => void;
};

type CagedMappingAddons = {
  createFlowLayer?: (options: FlowLayerOptions) => FlowLayerHandle;
};

const modules = import.meta.glob<CagedMappingAddons>(
  "../../../../cage/cage-submodule/src/mapping-addons/index.ts",
  { eager: true }
);

const caged: CagedMappingAddons = Object.values(modules)[0] ?? {};

export const createFlowLayer = caged.createFlowLayer;
