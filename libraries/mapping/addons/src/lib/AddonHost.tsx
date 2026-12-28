import { useEffect, useMemo, type ComponentType } from "react";

import {
  addonRegistry,
  ALWAYS_ON_KINDS,
  canRunKind,
  resolveAddonEntries,
  type AddonComponentProps,
  type AddonEntry,
} from "./registry";
import { AddonApi } from "./AddonApi";
import { isAddonInMapView, type AddonMapView } from "./addon-map-views";
import { applyAddonOverrides } from "./addon-overrides";
import { usePersistedAddonOverrides } from "./addon-overrides-storage";
import { useRouteAddons } from "./AddonStateContext";
import { useAddonInputs } from "./use-addon-inputs";
import { WorkflowGroupHost } from "./WorkflowGroupHost";

/**
 * Dev-time wiring check: every channel a configured addon `requires` must be
 * covered by some sibling's `provides`, so a UI addon without its headless
 * producer surfaces as a warning instead of a silently empty panel. A warning
 * rather than a throw: a half-configured route should still render its map.
 * Lives with the host rather than the provider, because the provider is the
 * generic core in `@carma-mapping/contexts` and has no registry access. An
 * addon that needs a store the app does not have is named here as well.
 */
const warnOnUnmetRequirements = (
  addons: readonly AddonEntry[] | undefined,
  hasStore: boolean
) => {
  const declared = resolveAddonEntries(addons);
  const entries = declared.filter(({ kind }) => canRunKind(kind, hasStore));
  for (const { kind } of declared) {
    if (!canRunKind(kind, hasStore)) {
      console.warn(
        `[ADDON STATE] addon "${kind}" works on the app's Redux store and is left out: the AddonProvider has none`
      );
    }
  }

  const provided = new Set<string>();
  for (const entry of entries) {
    for (const channel of addonRegistry[entry.kind].provides ?? []) {
      provided.add(channel);
    }
  }
  for (const entry of entries) {
    for (const channel of addonRegistry[entry.kind].requires ?? []) {
      if (!provided.has(channel)) {
        console.warn(
          `[ADDON STATE] addon "${entry.kind}" requires channel "${String(
            channel
          )}" but no configured addon provides it`,
          { configuredAddons: entries.map(({ kind }) => kind) }
        );
      }
    }
  }
};

/**
 * Lookup host for the active route's addons: resolves each addon's kind in
 * `addonRegistry` and mounts the kind's component, handing it the shared
 * interaction inputs (carma api, leaflet map, maplibre map, redux store).
 * Must render inside an `AddonProvider`, which brings the addon list and the
 * app's store, and inside the map contexts. An app gets both from
 * `CarmaMapProviderWrapper` (geoportal) or `CarmaMapWithAddons`. Without a
 * store the kinds that need one (`needsStore`) are left out.
 *
 * The always-on kinds come first and with every list, an empty one too.
 *
 * `mapView` is the view on screen. Entries limited to other views (`mapViews`)
 * are not mounted; without it every entry is, as before map views existed.
 */
export const AddonHost = ({ mapView }: { mapView?: AddonMapView }) => {
  const addons = useRouteAddons();
  // what the `addonManager` or `useAddonControl` switched on or off, from this
  // session or, on a route with a manager, from the last one; undefined while
  // nothing was switched, which mounts the plain route list
  const [overrides] = usePersistedAddonOverrides();
  const inputs = useAddonInputs();
  const hasStore = inputs.store !== undefined;

  useEffect(() => {
    if (import.meta.env.DEV) {
      warnOnUnmetRequirements(addons, hasStore);
    }
  }, [addons, hasStore]);

  const entries = useMemo(
    () => [
      ...ALWAYS_ON_KINDS.map((kind) => ({ kind, config: undefined })),
      ...applyAddonOverrides(resolveAddonEntries(addons), overrides).filter(
        ({ kind, mapViews }) =>
          !addonRegistry[kind].alwaysOn &&
          canRunKind(kind, hasStore) &&
          isAddonInMapView(
            { mapViews: mapViews ?? addonRegistry[kind].mapViews },
            mapView
          )
      ),
    ],
    [addons, overrides, mapView, hasStore]
  );

  /**
   * Keys are counted per kind, not by position in the list: switching one addon
   * off shifts the index of every later one, and a shifted key remounts an
   * addon that did not change. That cost the `addonManager` its open modal
   * whenever a kind declared before it was switched.
   */
  const seenPerKind = new Map<string, number>();

  return (
    <>
      <AddonApi />
      {/* the workflow groups' engines, on every route: a group that arrives
          from the persisted stack or a shared link finds its engine here */}
      {inputs.store && <WorkflowGroupHost store={inputs.store} />}
      {entries.map((addon) => {
        const ordinal = seenPerKind.get(addon.kind) ?? 0;
        seenPerKind.set(addon.kind, ordinal + 1);
        // the registry entry is typed per kind; the host renders the erased union
        const Component = addonRegistry[addon.kind].Component as
          | ComponentType<AddonComponentProps>
          | undefined;
        if (!Component) {
          return null;
        }
        return (
          <Component
            key={`${addon.kind}_${ordinal}`}
            {...inputs}
            config={addon.config}
            target={null}
          />
        );
      })}
    </>
  );
};
