import { gesundheitFachzwilling } from "./gesundheit";
import { bodenFachzwilling } from "./boden";
import { outletFachzwilling } from "./outlet";
import { addonsFachzwilling } from "./addons";
import { kommunalePlanungFachzwilling } from "./kommunalePlanung";
import { nachhaltigeStadtentwicklungFachzwilling } from "./nachhaltigeStadtentwicklung";
import { klimawandelUndAnpassungFachzwilling } from "./klimawandelUndAnpassung";
import { zukunftsfaehigeMobilitaetFachzwilling } from "./zukunftsfaehigeMobilitaet";
import { urbaneResilienzFachzwilling } from "./urbaneResilienz";
import { parksUndGruenanlagenFachzwilling } from "./parksUndGruenanlagen";
import { workflowsFachzwilling } from "./workflows";
import { projectionMappingFachzwilling } from "./projectionMapping";

import type { FachzwillingRoute } from "@carma-twin/app/constants/fachzwillinge";

/**
 * Wuppertal's Fachzwillinge. The app reads them through the active twin
 * (`app/twin-routes.ts`); nothing imported here may read that twin back while
 * it is evaluated.
 */
export const allFachzwillingRoutes: FachzwillingRoute[] = [
  kommunalePlanungFachzwilling,
  nachhaltigeStadtentwicklungFachzwilling,
  klimawandelUndAnpassungFachzwilling,
  zukunftsfaehigeMobilitaetFachzwilling,
  urbaneResilienzFachzwilling,
  parksUndGruenanlagenFachzwilling,
  bodenFachzwilling,
  gesundheitFachzwilling,
  outletFachzwilling,
  addonsFachzwilling,
  workflowsFachzwilling,
  projectionMappingFachzwilling,
];
