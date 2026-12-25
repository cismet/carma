import {
  applyAddonOverrides,
  isHostMountedKind,
  isSwitchableKind,
  UNSUSPENDABLE_KIND,
  type AddonOverridesState,
} from "./addon-overrides";
import {
  addonRegistry,
  canRunKind,
  normalizeAddonEntries,
  type AddonEntry,
  type AddonKind,
} from "./registry";

/**
 * The addons of a route as rows, one per registry kind: what is declared, what
 * is on, and why a switch is locked. The `addonManager` panel shows them to the
 * user, `useAddonControl` hands them to code that lists and switches addons.
 */

export const PER_LAYER_HINT =
  "wird pro Layer über den Layer-Button aktiviert, nicht für die ganze Route";
export const NEEDS_CONFIG_HINT =
  "braucht eine Konfiguration und kann nur von der Route deklariert werden";
export const MANAGER_HINT =
  "der Manager selbst, sonst gibt es keinen Weg zurück";
export const ALWAYS_ON_HINT = "gehört zur Karte und ist immer an";
export const NEEDS_STORE_HINT =
  "arbeitet mit den Layern des Geoportals und läuft in dieser App nicht";

export type AddonRow = {
  kind: AddonKind;
  /** declared by the route itself */
  declared: boolean;
  /** the settings the route declares */
  config?: unknown;
  /** on after the overrides; one of the 3D view still waits for that view */
  mounted: boolean;
  lockedReason?: string;
};

const lockedReasonOf = (
  kind: AddonKind,
  declared: boolean,
  hasStore: boolean
): string | undefined => {
  if (!isHostMountedKind(kind)) {
    return PER_LAYER_HINT;
  }
  if (addonRegistry[kind].alwaysOn) {
    return ALWAYS_ON_HINT;
  }
  if (!canRunKind(kind, hasStore)) {
    return NEEDS_STORE_HINT;
  }
  if (kind === UNSUSPENDABLE_KIND) {
    return MANAGER_HINT;
  }
  return !declared && !isSwitchableKind(kind) ? NEEDS_CONFIG_HINT : undefined;
};

/**
 * One row per registry kind, sorted by kind, with the overrides applied.
 * `hasStore` says whether the app has a Redux store (`useAddonStore`).
 */
export const addonRows = (
  addons: readonly AddonEntry[] | undefined,
  overrides: AddonOverridesState | undefined,
  hasStore: boolean
): AddonRow[] => {
  const entries = normalizeAddonEntries(addons);
  const declared = new Map<AddonKind, unknown>();
  for (const { kind, config } of entries) {
    // a kind declared twice shows the first config; the switch covers both
    if (!declared.has(kind)) {
      declared.set(kind, config);
    }
  }
  const mounted = new Set(
    applyAddonOverrides(entries, overrides).map(({ kind }) => kind)
  );

  return (Object.keys(addonRegistry) as AddonKind[])
    .sort((a, b) => a.localeCompare(b))
    .map((kind) => ({
      kind,
      declared: declared.has(kind),
      config: declared.get(kind),
      mounted:
        !!addonRegistry[kind].alwaysOn ||
        (mounted.has(kind) && canRunKind(kind, hasStore)),
      lockedReason: lockedReasonOf(kind, declared.has(kind), hasStore),
    }));
};
