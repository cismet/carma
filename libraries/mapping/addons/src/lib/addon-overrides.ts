import {
  addonRegistry,
  type AddonKind,
  type BareAddonKind,
  type ResolvedAddon,
} from "./registry";

/**
 * What the `addonManager` and `useAddonControl` may change about the route's
 * addon list at runtime, and what `AddonHost` applies before mounting. The
 * on/off decision, plus the settings of an addon the route does not declare. A
 * declared config is never touched: a suspended addon that is switched back on
 * is mounted from its route entry again. The state lives in the addon state
 * map, which `AddonProvider` resets on route switch, and survives a reload
 * through `addon-overrides-storage` where the route declares a manager.
 */
export type AddonOverridesState = {
  /** declared kinds the user switched off */
  readonly suspended: readonly AddonKind[];
  /** undeclared kinds the user switched on, mounted with their defaults */
  readonly enabled: readonly AddonKind[];
  /**
   * settings for kinds in `enabled`, brought by whoever switched them on;
   * ignored for a kind the route declares
   */
  readonly configs?: Readonly<Partial<Record<AddonKind, unknown>>>;
};

export const EMPTY_ADDON_OVERRIDES: AddonOverridesState = {
  suspended: [],
  enabled: [],
};

/**
 * The kind that does the switching, and therefore the one kind that must not be
 * switched off: without it there is no way back.
 */
export const UNSUSPENDABLE_KIND = "addonManager" satisfies AddonKind;

/**
 * Kinds the manager may switch on in a route that did not declare them. The
 * `satisfies` is the whole point: only a kind whose config is entirely optional
 * can be mounted with no config at all, which is exactly `BareAddonKind`, so
 * naming a kind here that needs a config is a compile error rather than an
 * addon that mounts without its inputs.
 */
export const SWITCHABLE_KINDS = [
  "attribution",
  "cameraRestriction",
  "freeCamera",
  "highlightFromFilter",
  "nearestFeature",
  "nearestFeatureApotheken",
  "nearestFeatureBahnhoefe",
  "nearestFeatureKrankenhaeuser",
  "originSearch",
  "routeModePicker",
  "routing",
  "locationSimulator",
  "routeScenarios",
  "routeToPoint",
  "vectorHighlight",
  "vectorHighlightControl",
  "vectorHighlightDebug",
  "libreTerrain",
  "mapStyle3d",
  "tiltedModels",
  "annotationOverlay",
  "annotationControl",
  "shadowSimulation",
  "visibleFeatureStatsSource",
  "visibleFeatureStatsPanel",
  "timeSlider",
  "tiltShift",
  "tiltShiftControl",
  "cageIndicatorBadge",
  "measurementsApi",
  "dataLayersApi",
] as const satisfies readonly BareAddonKind[];

export const isSwitchableKind = (kind: AddonKind): boolean =>
  (SWITCHABLE_KINDS as readonly AddonKind[]).includes(kind);

/**
 * Whether `AddonHost` is the one mounting this kind. Kinds with a trigger are
 * declared on a layer stack entry and mounted per layer by `TargetAddonHost`,
 * and `perTarget` kinds are declared on a layer and read off it by the host, so
 * for both the route-wide switch has nothing to act on. Decided by those two
 * alone, not by whether the kind has a `Component`: a caged kind resolves to no
 * component in a build without the cage submodule, and it is still a route-wide
 * addon there, just one that renders nothing.
 */
export const isHostMountedKind = (kind: AddonKind): boolean =>
  !addonRegistry[kind].trigger &&
  !addonRegistry[kind].perTarget &&
  !addonRegistry[kind].workflow;

/**
 * Whether this build actually carries the kind's implementation. False only for
 * caged kinds in a checkout without cage; the switch still works, there is just
 * nothing behind it, so the manager says so rather than pretending the kind is
 * something else.
 */
export const isImplementedKind = (kind: AddonKind): boolean => {
  const entry = addonRegistry[kind];
  return (
    !!entry.trigger ||
    !!entry.Component ||
    !!entry.perTarget ||
    !!entry.workflow
  );
};

/**
 * The overrides after switching one kind on or off. Both lists are written on
 * every switch: switching a declared kind off suspends it, switching it on
 * again only has to drop that suspension, and the same in reverse for an
 * undeclared kind. Keeping both in one update avoids a kind that is suspended
 * and enabled at once. `config` counts for an undeclared kind being switched
 * on; without one, settings brought earlier are dropped.
 */
export const toggleAddonOverride = (
  previous: AddonOverridesState,
  kind: AddonKind,
  on: boolean,
  config?: unknown
): AddonOverridesState => {
  const suspended = new Set(previous.suspended);
  const enabled = new Set(previous.enabled);
  const configs: Partial<Record<AddonKind, unknown>> = { ...previous.configs };
  delete configs[kind];
  if (on) {
    suspended.delete(kind);
    enabled.add(kind);
    if (config !== undefined) {
      configs[kind] = config;
    }
  } else {
    enabled.delete(kind);
    suspended.add(kind);
  }
  return { suspended: [...suspended], enabled: [...enabled], configs };
};

/** the route's entries as the host should mount them, overrides applied */
export const applyAddonOverrides = (
  entries: readonly ResolvedAddon[],
  overrides?: AddonOverridesState
): readonly ResolvedAddon[] => {
  if (!overrides) {
    return entries;
  }
  const { suspended, enabled, configs = {} } = overrides;

  const kept = entries.filter(
    ({ kind }) => kind === UNSUSPENDABLE_KIND || !suspended.includes(kind)
  );
  const declared = new Set(kept.map(({ kind }) => kind));
  // without settings only a kind that can do without them is mounted
  const added = enabled
    .filter(
      (kind) =>
        !declared.has(kind) &&
        (isSwitchableKind(kind) || configs[kind] !== undefined)
    )
    .map((kind) => ({ kind, config: configs[kind] } as ResolvedAddon));

  return added.length ? [...kept, ...added] : kept;
};
