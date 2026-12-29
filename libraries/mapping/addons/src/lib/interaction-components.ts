import type { ComponentType } from "react";

import type { Layer } from "@carma-mapping/layers";

import {
  HighlightInteractionPanel,
  HIGHLIGHT_TOOLS_INTERACTION_ID,
} from "../addons/VectorHighlight";
import {
  TimeSliderInteractionPanel,
  TIME_SLIDER_TOOLS_INTERACTION_ID,
} from "../addons/TimeSlider";
import {
  FloodInteractionPanel,
  FLOOD_TOOLS_INTERACTION_ID,
} from "../addons/FloodSimulation";
import {
  FlowFieldTuningInteractionPanel,
  FLOW_FIELD_TUNING_INTERACTION_ID,
} from "../addons/FlowField";
import {
  AnnotationInteractionPanel,
  ANNOTATION_TOOLS_INTERACTION_ID,
} from "../addons/Annotation";
import {
  TrafficInteractionPanel,
  TRAFFIC_TOOLS_INTERACTION_ID,
} from "../addons/TrafficAnimation";
import {
  Measurement3dInteractionPanel,
  MEASUREMENT3D_TOOLS_INTERACTION_ID,
} from "../addons/Measurement3d";
import {
  SpotHighlightsPanel,
  SPOT_HIGHLIGHTS_TOOLS_INTERACTION_ID,
} from "../addons/SpotHighlights";
import {
  ShadowInteractionPanel,
  SHADOW_TOOLS_INTERACTION_ID,
} from "../addons/ShadowSimulation/ShadowInteractionPanel";
import {
  TiltShiftInteractionPanel,
  TILT_SHIFT_TOOLS_INTERACTION_ID,
} from "../addons/TiltShift";
import {
  ObliqueInteractionPanel,
  OBLIQUE_TOOLS_INTERACTION_ID,
} from "../addons/ObliqueViewer";
import {
  RoutingInteractionPanel,
  ROUTING_TOOLS_INTERACTION_ID,
} from "../addons/Routing";
import { SitePlanInteractionPanel } from "../addons/SitePlanGeoref/SitePlanPanel";
import { SITE_PLAN_TOOLS_INTERACTION_ID } from "../addons/SitePlanGeoref/site-plan-layer-row";

/**
 * Panels addons contribute to the host's interaction view, keyed by the id of
 * the interaction button that opens them. The host merges this into its own
 * map, so an addon can bring a panel without the app knowing it exists.
 */
export const ADDON_INTERACTION_COMPONENTS: Record<
  string,
  ComponentType<{ layer: Layer }>
> = {
  [HIGHLIGHT_TOOLS_INTERACTION_ID]: HighlightInteractionPanel,
  [MEASUREMENT3D_TOOLS_INTERACTION_ID]: Measurement3dInteractionPanel,
  [TIME_SLIDER_TOOLS_INTERACTION_ID]: TimeSliderInteractionPanel,
  [FLOOD_TOOLS_INTERACTION_ID]: FloodInteractionPanel,
  // the row only offers the button that opens this under `?ff=admin`
  [FLOW_FIELD_TUNING_INTERACTION_ID]: FlowFieldTuningInteractionPanel,
  [ANNOTATION_TOOLS_INTERACTION_ID]: AnnotationInteractionPanel,
  // opened from the readout on the button of the layer that launched it
  [TRAFFIC_TOOLS_INTERACTION_ID]: TrafficInteractionPanel,
  [SPOT_HIGHLIGHTS_TOOLS_INTERACTION_ID]: SpotHighlightsPanel,
  // opened from the date and time readout on a shadow row
  [SHADOW_TOOLS_INTERACTION_ID]: ShadowInteractionPanel,
  [OBLIQUE_TOOLS_INTERACTION_ID]: ObliqueInteractionPanel,
  [TILT_SHIFT_TOOLS_INTERACTION_ID]: TiltShiftInteractionPanel,
  [ROUTING_TOOLS_INTERACTION_ID]: RoutingInteractionPanel,
  [SITE_PLAN_TOOLS_INTERACTION_ID]: SitePlanInteractionPanel,
};
