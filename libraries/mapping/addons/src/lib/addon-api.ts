import type { ApiCalls, ApiFunctionDescription } from "@carma-api";

import { compareApi } from "../addons/comparing/compare-api";
import { dataLayersApi } from "../addons/DataLayersApi/data-layers-api";
import { floodApi } from "../addons/FloodSimulation/flood-api";
import { measurementsApi } from "../addons/MeasurementsApi/measurements-api";
import { addonControlApi } from "./addon-control-api";
import type { AddonKind } from "./registry";

/**
 * The functions each addon adds to the carma API while it runs, by kind. The
 * addon registers the code when it mounts; what is here is known without it,
 * which is what tells a caller which addon to switch on.
 *
 * Data only, like the files it collects: the geoportal's Vite config imports
 * this one for `api.json`, so nothing it reaches may import more than zod,
 * types and relative files of the same sort.
 */
export const ADDON_API = {
  comparingControl: Object.values(compareApi),
  dataLayersApi: Object.values(dataLayersApi),
  floodSimulation: Object.values(floodApi),
  measurementsApi: Object.values(measurementsApi),
} as const satisfies Partial<
  Record<AddonKind, readonly ApiFunctionDescription[]>
>;

/** every function an app with addons has besides the core ones */
export const addonApiFunctions: ApiFunctionDescription[] = [
  ...Object.values(addonControlApi),
  ...Object.entries(ADDON_API).flatMap(([addon, functions]) =>
    functions.map((description) => ({ ...description, addon }))
  ),
];

/** the same for `carmaPage`: `carmaPage<CoreApiCalls & AddonApiCalls>(page)` */
export type AddonApiCalls = ApiCalls<
  | (typeof addonControlApi)[keyof typeof addonControlApi]
  | (typeof ADDON_API)[keyof typeof ADDON_API][number]
>;
