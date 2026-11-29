import type { Positions } from "@carma-mapping/map-controls-layout";
import type { RasterDemTerrainRuntimeOptions } from "@carma-mapping/engines/maplibre/terrain";
import type { RasterDemTerrainResource } from "@carma-commons/resources";

import type { SolarSelection } from "../core/solar-position";
import type {
  MeshErrorTargetPixels,
  ShadowQualityMultiplier,
  ShadowRenderQualityOptions,
} from "../core/shadow-types";

export type ShadowTerrainOptions = RasterDemTerrainResource &
  Omit<
    RasterDemTerrainRuntimeOptions,
    "onError" | "onContentChanged" | "receivesMapStyleTexture"
  >;

export type ShadowTerrainSourceOption = Readonly<{
  label: string;
  terrain: ShadowTerrainOptions;
}>;

export const SHADOW_TERRAIN_QUALITY = {
  STANDARD: "standard",
  HIGH: "high",
  MAX: "max",
  ULTRA: "ultra",
  EXTREME: "extreme",
} as const;

export type ShadowTerrainQuality =
  (typeof SHADOW_TERRAIN_QUALITY)[keyof typeof SHADOW_TERRAIN_QUALITY];

export type ShadowSceneOptions = {
  shadowAreaMeters?: number;
  terrain?: ShadowTerrainOptions;
  /** Independent surface used by MapLibre for basemap draping. */
  mapLibreTerrain?: RasterDemTerrainResource;
  terrainQuality?: ShadowTerrainQuality;
};

export const SHADOW_CONTROL_STYLE = {
  QUICK: "quick",
  CURVE: "curve",
} as const;

export type ShadowControlStyle =
  (typeof SHADOW_CONTROL_STYLE)[keyof typeof SHADOW_CONTROL_STYLE];

export const SHADOW_ANIMATION_MODE = {
  DAY: "day",
  YEAR: "year",
} as const;

export type ShadowAnimationMode =
  (typeof SHADOW_ANIMATION_MODE)[keyof typeof SHADOW_ANIMATION_MODE];

export type ShadowAnimationSpeed = 1 | 4 | 12;

export type ShadowSimulationConfig = {
  year?: number;
  initialDayOfYear?: number;
  initialMinutes?: number;
  latitude?: number;
  longitude?: number;
  timeZone?: string;
  shadowAreaMeters?: number;
  /** Primary terrain source, retained for single-source configurations. */
  terrain?: ShadowTerrainOptions;
  /** Pinned draping source; selecting a shadow source does not change it. */
  mapLibreTerrain?: RasterDemTerrainResource;
  /** Selectable terrain sources. The first entry is the initial source. */
  terrainSources?: readonly ShadowTerrainSourceOption[];
  controlPosition?: Positions;
  controlOrder?: number;
  /**
   * Offer the tiled shadow buffer (story-only while it matures). Off, the
   * layout is always the single buffer, whatever a persisted state says.
   */
  experimentalTiledShadows?: boolean;
};

export type ShadowSimulationState = ShadowRenderQualityOptions & {
  enabled: boolean;
  terrainColor: string;
  terrainSourceId?: string;
  terrainQuality?: ShadowTerrainQuality;
  buildingsFullOpacity: boolean;
  terrainGeometryProjection?: RasterDemTerrainRuntimeOptions["geometryProjection"];
  buildingColorMix: number;
  meshTextureSaturation?: number;
  /**
   * Gain on the mesh photo texture, 1 keeps it. The photo already carries
   * the capture day's shading and is lit again by the simulated sun.
   */
  meshTextureBrightness?: number;
  meshTextureColorCorrection?: boolean;
  buildingColor: string;
  shadowQuality: ShadowQualityMultiplier;
  meshErrorTarget?: MeshErrorTargetPixels;
  /** Show the host's tile loading manager diagnostics, when it offers them. */
  showTileDiagnostics?: boolean;
  /**
   * Replace the host's raster base maps with the vector base that can be
   * draped on terrain and 3D models. Off by default: the simulation drapes
   * whatever background is selected. Layers added on top are unaffected.
   */
  overrideBaseMapWithVectorStyle?: boolean;
  terrainErrorTarget?: MeshErrorTargetPixels;
  /** Optional explicit resident budget; absent uses adaptive device admission. */
  meshCacheBudgetBytes?: number;
  showSunDebugVector: boolean;
  showProjectionDebugView?: boolean;
  showDisplaySettings?: boolean;
  showTileBounds?: boolean;
  softSunShadows?: boolean;
  showMapStyleContent?: boolean;
  showMapStyleLabels?: boolean;
  showMapStyleElevationLines?: boolean;
  showMapStyleElevationLabels?: boolean;
  useTransmittanceLut?: boolean;
  useSkyIrradianceLut?: boolean;
  /**
   * Share of the atmosphere's colour in the direct sunlight, 0..1: 1 is the
   * physical tint (red with a low sun), 0 neutral light of the same
   * brightness. Absent means `DEFAULT_SHADOW_SUNLIGHT_TINT` (0.8).
   */
  sunlightTint?: number;
  /** CURVE opens the independent curve panel; quick controls remain available. */
  controlStyle?: ShadowControlStyle;
  animationMode?: ShadowAnimationMode;
  animationSpeed?: ShadowAnimationSpeed;
  /**
   * Realtime playback only: the seconds one full pass takes (a day, its
   * daylight window, or a year), whatever the frame rate. Replaces
   * `animationSpeed` there when set.
   */
  animationCycleSeconds?: number;
  /** Day playback skips night by default; false loops over all 24 hours. */
  animationDaylightOnly?: boolean;
  isAnimating?: boolean;
  shadowIntensity?: number;
};

export type ShadowDateState = SolarSelection;

export type ShadowSimulationStateAction =
  | ShadowSimulationState
  | ((previous: ShadowSimulationState | undefined) => ShadowSimulationState);

export type ShadowSimulationStateSetter = (
  action: ShadowSimulationStateAction
) => void;

export type ShadowDateStateAction =
  | ShadowDateState
  | ((previous: ShadowDateState | undefined) => ShadowDateState);

export type ShadowDateStateSetter = (action: ShadowDateStateAction) => void;
