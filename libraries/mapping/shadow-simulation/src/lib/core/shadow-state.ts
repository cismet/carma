import {
  SHADOW_ANIMATION_MODE,
  type ShadowSimulationState,
} from "../contracts/shadow-simulation";
import {
  DEFAULT_SHADOW_INTENSITY,
  DEFAULT_SHADOW_SUNLIGHT_TINT,
} from "./shadow-types";

export const resetShadowSimulationState = (
  state: ShadowSimulationState
): ShadowSimulationState => {
  return {
    ...state,
    animationMode: SHADOW_ANIMATION_MODE.DAY,
    animationSpeed: 4,
    isAnimating: false,
    shadowIntensity: DEFAULT_SHADOW_INTENSITY,
    meshTextureColorCorrection: true,
    showSunDebugVector: true,
    showTileBounds: true,
    showProjectionDebugView: false,
    showDisplaySettings: false,
    showMapStyleContent: true,
    showMapStyleLabels: true,
    // the base map's contour lines and elevation numbers show as without shadows
    showMapStyleElevationLines: true,
    showMapStyleElevationLabels: true,
    useTransmittanceLut: true,
    useSkyIrradianceLut: true,
    sunlightTint: DEFAULT_SHADOW_SUNLIGHT_TINT,
    shadowBufferLayout: undefined,
    shadowBufferFormat: undefined,
    shadowSunDiscSamples: undefined,
    shadowMsaaSamples: undefined,
    shadowGroundTexelFit: undefined,
    shadowAdaptiveQuality: undefined,
  };
};
