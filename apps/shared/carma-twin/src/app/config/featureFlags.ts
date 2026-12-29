import { Deployment, type DeploymentTarget } from "@carma-commons/utils";
import { FeatureFlagConfig } from "@carma-providers/feature-flag";

export const featureFlagConfig: FeatureFlagConfig = {
  isDeveloperMode: {
    default: false,
    alias: "dev",
  },
  isDebugMode: {
    // general debug mode
    default: false,
    alias: "debug",
  },
  featureFlagLibreMap: {
    default: false,
    alias: "ng",
  },
  featureFlagLeafletMap: {
    default: false,
    alias: "leaflet",
  },
  extendedSharing: {
    default: false,
    alias: "extendedSharing",
  },
  isSnappingEnabled: {
    default: true,
    alias: "snapping",
  },
  featureFlagCesiumAnnotationAllTools: {
    default: false,
    alias: "alltools",
  },
  debugTileBoundaries: {
    default: false,
    alias: "debugTileBoundaries",
  },
  featureFlagTracking: {
    default: true,
    alias: "tracking",
  },
  featureFlagFachzwillinge: {
    default: false,
    alias: "fz",
  },
  // makes a checkout with cage behave like one without it, so the open-source
  // fallbacks can be looked at without unlinking the submodule
  featureFlagNoCage: {
    default: false,
    alias: "nocage",
  },
  // tools that are ours rather than the product's: parameter panels, raw
  // readouts, anything a visitor should never be offered. First user is the
  // flow field's tuning panel.
  isAdminMode: {
    default: false,
    alias: "admin",
  },
  // a screen without keyboard: what Escape does elsewhere gets a button
  // (first user: clearing the selection)
  featureFlagTouchscreen: {
    default: false,
    alias: "touchscreen",
  },
  // the miniature (tilt-shift) look in the plain geoportal's 3D view;
  // without it the look is not there at all, there is no button for it
  featureFlagTiltShift: {
    default: false,
    alias: "tiltShift",
  },
  // what the arrow key navigation measures: dots on the objects, lines with
  // numbers to the candidates and the readout at the bottom of the map. The
  // keys themselves work without it
  featureFlagKeyboardNavExplain: {
    default: false,
    alias: "keyboardNavExplain",
  },
  // the Stadtplan styles as published (`stadtplan/`) instead of the variants
  // on the lean ALKIS test tileset (`stadtplanX/`); read once at load, see
  // stadtplanStyles.ts. TECH-DEBT(2027-01-20): goes with the stadtplanX trial,
  // see there
  featureFlagNoStyleOptimization: {
    default: false,
    alias: "noStyleOptimization",
  },
};

type FeatureFlagConfigEntry = FeatureFlagConfig[string];
type FeatureFlagConfigOverrides = Record<string, FeatureFlagConfigEntry>;

export const devFeatureFlagConfig: FeatureFlagConfigOverrides = {};

export const liveFeatureFlagConfig: FeatureFlagConfigOverrides = {};

const mergeFeatureFlagConfig = (
  base: FeatureFlagConfig,
  overrides: FeatureFlagConfigOverrides
): FeatureFlagConfig => ({ ...base, ...overrides });

export const getFeatureFlagConfig = (
  deployment: DeploymentTarget | null
): FeatureFlagConfig => {
  switch (deployment) {
    case Deployment.DEV:
      return mergeFeatureFlagConfig(featureFlagConfig, devFeatureFlagConfig);
    case Deployment.LIVE:
      return mergeFeatureFlagConfig(featureFlagConfig, liveFeatureFlagConfig);
    default:
      return featureFlagConfig;
  }
};
