import type { FachzwillingRoute } from "./constants/fachzwillinge";
import { twin } from "./twin";

/**
 * The active instance's thematic routes as declared, kept out of the
 * `fachzwillinge` barrel so consumers that only need the raw list do not pull
 * the barrel's catalog and feature-flag machinery with it. The store needs
 * exactly that: the barrel imports the ui slice for its control defaults and
 * the ui slice imports the store back, so reading a route from the barrel
 * while the store is being built would close a cycle.
 */
export const twinRoutes: FachzwillingRoute[] = twin.routes ?? [];

/**
 * The route registered for a hash path such as "/gesundheit", availability
 * not applied: for the boot-time lookups (storage namespace, background) that
 * run before the barrel's filtered list exists.
 */
export const findTwinRouteByPath = (
  routePath: string
): FachzwillingRoute | undefined =>
  twinRoutes.find((route) => routePath === `/${route.path}`);
