import { resolveFeatureFlags } from "@carma-providers/feature-flag";

import { featureFlagConfig } from "./featureFlags";

/*
 * Where the geoportal takes the vector Stadtplan styles from.
 *
 * `stadtplanX/` holds the same styles as `stadtplan/`, but with ALKIS taken
 * from the alkisX test tileset, whose zooms 9-13 carry only the building
 * layers with the attributes the style reads (z12 whole city 2.9 MB instead
 * of 35.7 MB gzip). The geoportal uses it by default; `ff=noStyleOptimization`
 * in the url hash switches back to the published `stadtplan/` styles. Other
 * apps get `stadtplan/` from the shared named layers.
 *
 * Resolved once at module load, like the availability context: toggling the
 * flag needs a reload.
 *
 * TECH-DEBT(2027-01-20): the stadtplanX move is on trial. If nobody has
 * complained about the Stadtplan by then, the lean ALKIS becomes the
 * published one (the pipeline builds `alkis` like `alkisX`, so `stadtplan/`
 * is lean) and everything of the trial goes:
 * - this file and its use in geoportalBackground.ts (the geoportal's own
 *   stadtplan_vector / stadtplan_nacht / stadtplan_ohne_schrift entries) and
 *   in fachzwillinge/projectionMapping.ts (back to the shared named layers)
 * - the flag featureFlagNoStyleOptimization in featureFlags.ts
 * - `stadtplanX/` and the `alkisX` tileset on tiles.cismet.de
 * `scripts/geoportal-load-time.mjs` compares both variants until then.
 */
const noStyleOptimization =
  resolveFeatureFlags(featureFlagConfig).featureFlagNoStyleOptimization ===
  true;

const STADTPLAN_STYLES = noStyleOptimization
  ? "https://tiles.cismet.de/stadtplan"
  : "https://tiles.cismet.de/stadtplanX";

export const stadtplanStyleUrl = (file: string): string =>
  `${STADTPLAN_STYLES}/${file}`;
